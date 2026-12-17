"use client";

import { useEffect, useRef } from "react";
import { useAuth, useClerk, useUser } from "@clerk/nextjs";
import { registerClerkTokenRefresher, registerClerkTokenSource } from "@/lib/auth-token";
import { getPlatformToken } from "@/lib/clerk-template";
import { decodeClerkExpiry, decodeClerkUserId } from "@/lib/clerk-user-id";
import { setClerkSession } from "@/lib/clerk-session";
import { clearClerkSessionCookie, syncClerkSessionCookie } from "@/lib/decane-session-cookie";
import { rememberDisplayProfile } from "@/lib/display-profile";

// Hands the Clerk session's token to the transport layer, so apiFetch (a plain
// module, no React context) can attach it, and publishes the session to the
// app-wide store the auth seam reads. Renders nothing; must sit inside
// ClerkProvider.
//
// Clerk's getToken() is async while the transport's contract is synchronous,
// so this bridge caches the token and registers a reader of the cache, the
// same shape as the Decane bridge. A browser navigation such as the chess
// iframe cannot attach an Authorization header, and Clerk's own short-lived
// session cookie can lag behind the refreshed token, so mirror the fresh token
// into our narrow /api cookie too (same shape as DecaneTokenBridge).
//
// Only a MAPPED session is published: a Clerk account still mid-upgrade has
// no uid claim yet, and letting its token win would retarget every ordinary
// app request at a session the backend rejects. Until link/provision lands a
// uid, the app keeps running on the Decane session.
export function ClerkTokenBridge() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { signOut } = useClerk();
  const { user } = useUser();
  const tokenRef = useRef<string | null>(null);
  const signOutRef = useRef(signOut);

  useEffect(() => {
    signOutRef.current = signOut;
  }, [signOut]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) {
      tokenRef.current = null;
      registerClerkTokenSource(null);
      registerClerkTokenRefresher(null);
      clearClerkSessionCookie();
      setClerkSession({ loaded: isLoaded, uid: null, signOut: null });
      return;
    }
    let cancelled = false;
    const usable = (token: string | null) => {
      if (!token) return null;
      const uid = decodeClerkUserId(token);
      const expiresAt = decodeClerkExpiry(token);
      if (!uid || (expiresAt !== null && expiresAt <= Date.now() + 10_000)) return null;
      return { token, uid };
    };
    const refresh = async () => {
      try {
        // Template first: the SDK serves a cached copy while it is fresh,
        // which is the cheap path. Only when that copy is missing, has no
        // uid, or is expired/imminent do we force a network mint — the SDK
        // otherwise hands back its cached template token indefinitely, and
        // production polling sent the same dead token for minutes. Forcing
        // skipCache on every call is avoided: template mints are network
        // requests and rate-limited.
        const minted =
          usable(await getPlatformToken(getToken)) ??
          usable(await getPlatformToken(getToken, { skipCache: true }));
        if (cancelled) return;
        if (minted) {
          tokenRef.current = minted.token;
          syncClerkSessionCookie(minted.token);
          setClerkSession({
            loaded: true,
            uid: minted.uid,
            signOut: () => signOutRef.current(),
          });
          return;
        }
        // Last resort: publish a fresh PLAIN session token. The browser
        // cannot read a uid from it (so the session store stays unmapped),
        // but the server resolves the platform uid from Clerk for verified
        // plain tokens — far better than sending nothing, which strands
        // requireAuth callers on "auth not ready" forever when template
        // minting stalls. An expired plain token is never published.
        let plain: string | null = null;
        try {
          plain = await getToken({ skipCache: true });
        } catch {
          plain = null;
        }
        if (cancelled) return;
        const plainExpiry = plain ? decodeClerkExpiry(plain) : null;
        const usablePlain =
          plain && (plainExpiry === null || plainExpiry > Date.now() + 10_000) ? plain : null;
        tokenRef.current = usablePlain;
        if (usablePlain) syncClerkSessionCookie(usablePlain);
        setClerkSession({ loaded: true, uid: null, signOut: null });
      } catch {
        // Keep the last good token; Clerk refreshes it on the next tick.
      }
    };
    registerClerkTokenSource(() => tokenRef.current);
    registerClerkTokenRefresher(async () => {
      const fresh = usable(await getPlatformToken(getToken, { skipCache: true }));
      if (fresh) {
        tokenRef.current = fresh.token;
        syncClerkSessionCookie(fresh.token);
        return fresh.token;
      }
      try {
        const plain = await getToken({ skipCache: true });
        const expiry = plain ? decodeClerkExpiry(plain) : null;
        if (plain && (expiry === null || expiry > Date.now() + 10_000)) {
          tokenRef.current = plain;
          syncClerkSessionCookie(plain);
          return plain;
        }
      } catch {
        // Fall through with no fresh token.
      }
      tokenRef.current = null;
      return null;
    });
    void refresh();
    // Clerk session tokens are short-lived (~60s); getToken() serves a cached
    // one until it is due, then refreshes. Poll comfortably inside that.
    const timer = setInterval(() => void refresh(), 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      tokenRef.current = null;
      registerClerkTokenSource(null);
      registerClerkTokenRefresher(null);
      // Deliberately no session-store clear here: this effect re-runs on
      // getToken identity changes, and wiping the store on every re-run
      // flickered the whole app signed-out for a tick. A settled sign-out is
      // handled by the !isSignedIn branch above.
    };
  }, [isLoaded, isSignedIn, getToken]);

  // What Clerk knows about the person, kept device-side like the Decane
  // profile so the shell can greet them before any query resolves.
  useEffect(() => {
    if (!isSignedIn || !user) return;
    rememberDisplayProfile({
      ...(user.fullName ? { name: user.fullName } : {}),
      ...(user.primaryEmailAddress?.emailAddress
        ? { email: user.primaryEmailAddress.emailAddress }
        : {}),
      ...(user.imageUrl ? { picture: user.imageUrl } : {}),
    });
  }, [isSignedIn, user]);

  return null;
}
