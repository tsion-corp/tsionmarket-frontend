import type { NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { extractAccessToken } from "@/lib/server/auth";
import { verifyClerkAccessToken } from "@/lib/server/clerk";

export interface ClerkSession {
  /** The platform uid from the token's `uid` claim. */
  userId: string;
  /** The verified Clerk session token, for forwarding to the services. */
  token: string;
}

// Resolves the caller's Clerk session for a server route. Normally the
// request's cookies carry the session and auth() finds it; the fallback
// accepts the token the caller attached (the shared client sends the
// Clerk session as the bearer) and verifies it the same way, so a request
// without cookie attachment still resolves the session it carries.
export async function resolveClerkSession(req: NextRequest): Promise<ClerkSession | null> {
  const { userId, getToken } = await auth();
  if (userId) {
    const token = await getToken();
    if (token) return { userId, token };
  }
  const token = extractAccessToken(req);
  if (token) {
    const claims = await verifyClerkAccessToken(token);
    if (claims?.provider === "clerk" && claims.userId) {
      return { userId: claims.userId, token };
    }
  }
  return null;
}
