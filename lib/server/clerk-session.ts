import type { NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { extractAccessToken } from "@/lib/server/auth";
import { getPlatformToken } from "@/lib/clerk-template";
import { verifyClerkAccessToken, verifyClerkUpgradeToken } from "@/lib/server/clerk";

export interface ClerkSession {
  userId: string;
  /** The verified Clerk session token, for forwarding to the services. */
  token: string;
}

export interface ClerkUpgradeSession extends ClerkSession {
  /** Null until link/provision assigns the platform id. */
  uid: string | null;
}

// The upgrade flow gets its token straight from Clerk's client SDK. A separate
// header is required because the shared bearer may still hold the old session.
export const CLERK_UPGRADE_TOKEN_HEADER = "x-clerk-authorization";

function bearer(req: NextRequest, name: string): string | null {
  const header = req.headers.get(name);
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) || null : null;
}

async function sessionFromCookies(): Promise<ClerkSession | null> {
  const { userId, getToken } = await auth();
  if (!userId) return null;
  const token = await getPlatformToken(getToken);
  return token ? { userId, token } : null;
}

async function upgradeSessionFromToken(token: string): Promise<ClerkUpgradeSession | null> {
  const claims = await verifyClerkUpgradeToken(token);
  return claims ? { userId: claims.clerkUserId, uid: claims.uid, token } : null;
}

/** What the wallet proxy learned about the caller's Clerk session. */
export type WalletClerkSession =
  { kind: "mapped"; userId: string; token: string } | { kind: "unmapped" } | { kind: "none" };

// Resolves the caller's Clerk session for the wallet proxy.
//
// Three outcomes, kept apart on purpose. A mapped session carries the platform
// uid and is forwarded. An UNMAPPED session is a real, verified sign-in whose
// account has no platform uid yet (link/provision has not run): the wallet
// proxy answers that with a setup error instead of forwarding the token,
// because the wallet service refuses it with the same generic "Invalid or
// expired session" as a bad token. None means no usable session at all.
//
// Normally the request's cookies carry the session; the fallback accepts the
// bearer the shared client attaches. Every candidate is verified before it
// counts, so a raw cookie or a stale token is never mistaken for a session.
export async function resolveWalletClerkSession(req: NextRequest): Promise<WalletClerkSession> {
  const cookieSession = await sessionFromCookies();
  if (cookieSession) {
    const claims = await verifyClerkAccessToken(cookieSession.token);
    if (claims) return { kind: "mapped", userId: claims.userId, token: cookieSession.token };
    if (await verifyClerkUpgradeToken(cookieSession.token)) return { kind: "unmapped" };
    // A cookie token that does not verify may be the one Clerk is rotating.
    // The request's own bearer below can still be the mapped session.
  }
  const token = extractAccessToken(req);
  if (!token) return { kind: "none" };
  const claims = await verifyClerkAccessToken(token);
  if (claims) return { kind: "mapped", userId: claims.userId, token };
  if (await verifyClerkUpgradeToken(token)) return { kind: "unmapped" };
  return { kind: "none" };
}

// Link/provision must accept a session with no platform uid yet. Prefer the
// fresh token explicitly supplied by the upgrade page, then Clerk's cookies,
// then the request's ordinary token. Every candidate is cryptographically
// verified here and verified again by the migration service.
export async function resolveClerkUpgradeSession(
  req: NextRequest
): Promise<ClerkUpgradeSession | null> {
  const dedicated = bearer(req, CLERK_UPGRADE_TOKEN_HEADER);
  if (dedicated) return upgradeSessionFromToken(dedicated);

  const cookieSession = await sessionFromCookies();
  if (cookieSession) return { ...cookieSession, uid: null };

  const token = extractAccessToken(req);
  return token ? upgradeSessionFromToken(token) : null;
}
