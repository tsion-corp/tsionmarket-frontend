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

// Resolves the caller's MAPPED Clerk session for ordinary app routes. Normally
// the request's cookies carry it; the fallback accepts the bearer the shared
// client attaches. Unmapped sessions are rejected by verifyClerkAccessToken.
export async function resolveClerkSession(req: NextRequest): Promise<ClerkSession | null> {
  const cookieSession = await sessionFromCookies();
  if (cookieSession) {
    const claims = await verifyClerkAccessToken(cookieSession.token);
    if (claims) return { userId: claims.userId, token: cookieSession.token };
    // An unmapped cookie token is stale during account setup. Do not forward
    // it to ordinary services: the wallet route can still use the old session
    // until the handoff publishes the refreshed, mapped token.
  }
  const token = extractAccessToken(req);
  if (!token) return null;
  const claims = await verifyClerkAccessToken(token);
  return claims ? { userId: claims.userId, token } : null;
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
