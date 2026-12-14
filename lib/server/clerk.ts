import "server-only";

import { verifyToken } from "@clerk/nextjs/server";
import type { AccessClaims } from "@/lib/server/auth";
import { walletServiceBase } from "@/lib/server/wallet-service";

// Clerk is the session provider for migrated and new users (ADR-0016 in the
// backend repo). The platform uid rides in the token's `uid` claim — the
// Clerk user's external_id, set by the migration service's link/provision.
// A token without it may just be a plain session token (the cookie Clerk
// sets itself, or a browser template mint that fell back): for an account
// whose external_id IS set, that is the same mapped identity with the claim
// delivered late, so verifyClerkAccessToken resolves it from Clerk's API
// (see resolvePlatformUid). An account with no external_id at all is not
// set up yet and must never reach a money route: only the wallet-upgrade
// link/provision routes accept such a session, and they read the raw claims
// via verifyClerkUpgradeToken.

export function clerkConfigured(): boolean {
  return Boolean(process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
}

function authorizedParties(): string[] | undefined {
  const value = process.env.CLERK_AUTHORIZED_PARTIES?.trim();
  if (!value) return undefined;
  const parties = value
    .split(",")
    .map((party) => party.trim())
    .filter(Boolean);
  return parties.length ? parties : undefined;
}

interface VerifiedClerkToken {
  uid: string | null;
  clerkUserId: string;
  sessionId: string;
  issuedAt: number;
  expiration: number;
}

export interface ClerkUpgradeClaims {
  /** Null until link/provision assigns the platform id. */
  uid: string | null;
  clerkUserId: string;
}

async function verifyClerkToken(token: string): Promise<VerifiedClerkToken | null> {
  if (!clerkConfigured()) return null;
  try {
    // `authorizedParties` is deliberately NOT passed to verifyToken: from
    // @clerk/backend 3.11.1 it rejects a token whose `azp` is missing, and
    // Clerk itself mints those — cookie tokens from top-level navigations
    // carry no Origin, and the native SDKs never send one (clerk/javascript
    // #9249). Enforce the allowlist below only when the claim is actually
    // present, which is the pre-3.11.1 behaviour.
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    const parties = authorizedParties();
    const azp = payload.azp;
    if (parties && typeof azp === "string" && azp && !parties.includes(azp)) return null;
    const uid = (payload as Record<string, unknown>).uid;
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    return {
      uid: typeof uid === "string" && uid ? uid : null,
      clerkUserId: payload.sub,
      sessionId: typeof payload.sid === "string" ? payload.sid : payload.sub,
      issuedAt: typeof payload.iat === "number" ? payload.iat : 0,
      expiration: typeof payload.exp === "number" ? payload.exp : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies a Clerk session token. Fail-closed like the other issuers: any
 * problem resolves to null. The userId is the PLATFORM uid (`uid` claim),
 * not Clerk's `user_…` id, so rows and query keys match the backend's.
 *
 * A verified token with no `uid` claim (plain session/cookie token) is
 * resolved against Clerk's user record: the signature has already been
 * checked, so `external_id` from the admin API is the same claim the
 * template would have carried. Unmapped accounts (no external_id) still
 * resolve to null.
 */
export async function verifyClerkAccessToken(token: string): Promise<AccessClaims | null> {
  const claims = await verifyClerkToken(token);
  if (!claims) return null;
  const uid = claims.uid ?? (await resolvePlatformUid(claims.clerkUserId));
  if (!uid) return null;
  return {
    provider: "clerk",
    userId: uid,
    sessionId: claims.sessionId,
    issuedAt: claims.issuedAt,
    expiration: claims.expiration,
    providerSubject: claims.clerkUserId,
  };
}

// Positive resolutions cache for a minute; negative ones (unmapped account,
// or Clerk unreachable) for 10s so every request does not re-ask Clerk.
const PLATFORM_UID_TTL_MS = 60_000;
const PLATFORM_UID_NEGATIVE_TTL_MS = 10_000;
const PLATFORM_UID_CACHE_MAX_ENTRIES = 1_000;
const platformUidCache = new Map<string, { uid: string | null; expiresAt: number }>();

async function resolvePlatformUid(clerkUserId: string): Promise<string | null> {
  const cached = platformUidCache.get(clerkUserId);
  if (cached && cached.expiresAt > Date.now()) return cached.uid;
  let uid: string | null = null;
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
      headers: {
        authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`,
        accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (res.ok) {
      const user = (await res.json()) as { external_id?: unknown };
      uid = typeof user.external_id === "string" && user.external_id ? user.external_id : null;
    }
  } catch {
    return null;
  }
  if (platformUidCache.size >= PLATFORM_UID_CACHE_MAX_ENTRIES) platformUidCache.clear();
  platformUidCache.set(clerkUserId, {
    uid,
    expiresAt: Date.now() + (uid ? PLATFORM_UID_TTL_MS : PLATFORM_UID_NEGATIVE_TTL_MS),
  });
  return uid;
}

/**
 * The link/provision routes are the one place a session WITHOUT a platform uid
 * is valid: assigning that uid is their job. Mirrors the backend's
 * buildClerkLinkVerifier (requireUid: false); never use this on money routes.
 */
export async function verifyClerkUpgradeToken(token: string): Promise<ClerkUpgradeClaims | null> {
  const claims = await verifyClerkToken(token);
  return claims ? { uid: claims.uid, clerkUserId: claims.clerkUserId } : null;
}

export interface ClerkWalletAddresses {
  evmAddress: string | null;
  solanaAddress: string | null;
}

// Template tokens minted server-side from a verified session id, cached
// until shortly before their ~60s expiry. crypto-wallet requires the `uid`
// claim, which a plain session token does not carry; minting from the sid
// (already signature-checked by the caller) delivers the same claim without
// depending on the browser's template mint.
const mintedTokenCache = new Map<string, { token: string; expiresAt: number }>();

function clerkSessionIdOf(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(
      Buffer.from(base64 + "=".repeat((4 - (base64.length % 4)) % 4), "base64").toString("utf8")
    ) as { sid?: unknown };
    return typeof claims.sid === "string" && claims.sid ? claims.sid : null;
  } catch {
    return null;
  }
}

async function mintClerkTemplateToken(sessionId: string): Promise<string | null> {
  const cached = mintedTokenCache.get(sessionId);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  try {
    const res = await fetch(
      `https://api.clerk.com/v1/sessions/${encodeURIComponent(sessionId)}/tokens/worldstreet`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`,
          accept: "application/json",
          "content-type": "application/json",
        },
        body: "{}",
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
      }
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { jwt?: unknown };
    if (typeof body.jwt !== "string" || !body.jwt) return null;
    if (mintedTokenCache.size >= 1_000) mintedTokenCache.clear();
    mintedTokenCache.set(sessionId, { token: body.jwt, expiresAt: Date.now() + 40_000 });
    return body.jwt;
  } catch {
    return null;
  }
}

/**
 * A Clerk user's wallet is their self-custody package in crypto-wallet. Read
 * it with the caller's own session (the same call the browser makes through
 * /api/wallet-upgrade/wallet) and take the public addresses from the package.
 *
 * Three outcomes, kept apart: no wallet yet (404) → null addresses, the user
 * is authenticated but has nothing to send from; an outage or a refused
 * session → null overall, so the caller is treated as unauthenticated rather
 * than half-identified; a package → its addresses.
 */
export async function clerkWalletAddresses(token: string): Promise<ClerkWalletAddresses | null> {
  const base = walletServiceBase();
  if (!base) return null;
  // Prefer a server-minted template token (carries `uid`, which crypto-wallet
  // requires) when the caller's token is a plain session token; fall back to
  // the caller's token unchanged when no sid can be read or minting fails.
  const sessionId = clerkSessionIdOf(token);
  const bearer = (sessionId ? await mintClerkTemplateToken(sessionId) : null) ?? token;
  let res: Response;
  try {
    res = await fetch(`${base}/wallets/me`, {
      headers: { accept: "application/json", authorization: `Bearer ${bearer}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return null;
  }
  if (res.status === 404) return { evmAddress: null, solanaAddress: null };
  if (!res.ok) return null;
  try {
    const body = (await res.json()) as {
      data?: {
        package?: {
          accounts?: Array<{
            family?: string;
            // Current wallet-package shape: `canonicalAddress` plus one entry
            // per network in `addresses`, the canonical one flagged.
            canonicalAddress?: string;
            addresses?: Array<{ address?: string; isCanonical?: boolean }>;
            // Older packages carried a bare `address`; keep reading them.
            address?: string;
          }>;
        };
      };
    };
    const accounts = body.data?.package?.accounts ?? [];
    const find = (family: string): string | null => {
      const account = accounts.find((item) => item.family === family);
      if (!account) return null;
      if (account.canonicalAddress) return account.canonicalAddress;
      const entries = account.addresses ?? [];
      return (
        entries.find((entry) => entry.isCanonical && entry.address)?.address ??
        entries.find((entry) => entry.address)?.address ??
        account.address ??
        null
      );
    };
    return { evmAddress: find("evm"), solanaAddress: find("solana") };
  } catch {
    return null;
  }
}
