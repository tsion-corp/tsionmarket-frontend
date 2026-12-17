"use client";

import { resolveAuthTokens as resolvePrivyAuthTokens, type AuthTokens } from "@/lib/privy-token";
import { decodeClerkExpiry } from "@/lib/clerk-user-id";

// The one place the transport gets its bearer token. Three identities exist
// during the migration windows and the caller names which one it wants:
//
// - "current": the app's identity. Clerk first when a Clerk session is live
//   (migrated and new users), then Decane; Privy only when no Decane token
//   source is registered at all (the prediction reclaim page mounts Privy
//   without a Decane session).
// - "legacy": the OLD Privy identity, and nothing else. Used only by the
//   migration flow, for calls that must act on the old wallets: the chess
//   cashier withdrawal, the Kash points claim, the gas-sponsor service.
//   Yields no token when Privy is not mounted or not signed in.
//
// The default is "current" on purpose. Privy's getters are module-level, so a
// live Privy session inside the migration flow would otherwise leak into every
// ordinary dashboard request and retarget them at the old wallet.
//
// Decane's getAccessToken() is synchronous and lives on the kit's React
// context, so the provider tree registers it here at mount through
// registerDecaneTokenSource (see components/providers/decane-token-bridge.tsx).
// Clerk's getToken() is ASYNC, so its bridge caches the token and registers a
// synchronous reader of the cache (components/providers/clerk-token-bridge.tsx).
// Neither Decane nor Clerk has an identity-token equivalent; idToken is null
// for both and routes resolve the user from the verified claims instead.

export type { AuthTokens };

export type AuthIdentity = "current" | "legacy";

type DecaneTokenSource = () => string | null;

let decaneTokenSource: DecaneTokenSource | null = null;

export function registerDecaneTokenSource(source: DecaneTokenSource | null): void {
  decaneTokenSource = source;
}

type ClerkTokenSource = () => string | null;
type ClerkTokenRefresher = () => Promise<string | null>;

let clerkTokenSource: ClerkTokenSource | null = null;
let clerkTokenRefresher: ClerkTokenRefresher | null = null;

export function registerClerkTokenSource(source: ClerkTokenSource | null): void {
  clerkTokenSource = source;
}

export function registerClerkTokenRefresher(refresher: ClerkTokenRefresher | null): void {
  clerkTokenRefresher = refresher;
}

/**
 * The live Decane access token, read synchronously, or null when there is no
 * session (or no provider has registered yet). For the one place a token has
 * to travel by URL — the hand-off to the Square, which is another app —
 * rather than by header; everything else goes through resolveAuthTokens.
 */
export function peekDecaneAccessToken(): string | null {
  return decaneTokenSource ? decaneTokenSource() : null;
}

interface AuthTokenResolverDeps {
  resolvePrivyTokens: () => Promise<AuthTokens>;
  // null when no Decane provider has registered a source; a string or null
  // from the source itself once one has.
  getDecaneToken: () => string | null;
  hasDecaneSource: () => boolean;
  // The cached Clerk session token, or null when there is no live Clerk
  // session (including while the bridge is still fetching its first token).
  getClerkToken: () => string | null;
  // Optional force-refresh for a cached Clerk token whose `exp` has passed
  // (backgrounded tabs throttle the bridge's refresh timer).
  refreshClerkToken?: () => Promise<string | null>;
}

const NO_TOKENS: AuthTokens = { accessToken: null, idToken: null };

// Builds the resolver over injected sources. The real one is exported below;
// tests build their own with fakes.
export function createAuthTokenResolver({
  resolvePrivyTokens,
  getDecaneToken,
  hasDecaneSource,
  getClerkToken,
  refreshClerkToken,
}: AuthTokenResolverDeps): (identity?: AuthIdentity) => Promise<AuthTokens> {
  const privy = async (): Promise<AuthTokens> => {
    try {
      return await resolvePrivyTokens();
    } catch {
      // Privy's module-level getters can throw when no PrivyProvider is
      // mounted, which is the post-cutover normal on every ordinary route.
      return NO_TOKENS;
    }
  };

  return async function resolveTokens(identity: AuthIdentity = "current"): Promise<AuthTokens> {
    if (identity === "legacy") return privy();
    const clerkToken = getClerkToken();
    if (clerkToken) {
      const exp = decodeClerkExpiry(clerkToken);
      if (exp === null || exp > Date.now() + 5_000) {
        return { accessToken: clerkToken, idToken: null };
      }
      if (refreshClerkToken) {
        try {
          const fresh = await refreshClerkToken();
          if (fresh) return { accessToken: fresh, idToken: null };
        } catch {
          // Fall through to no token rather than sending a known-dead one.
        }
      }
      return NO_TOKENS;
    }
    if (hasDecaneSource()) {
      const decaneToken = getDecaneToken();
      return decaneToken ? { accessToken: decaneToken, idToken: null } : NO_TOKENS;
    }
    return privy();
  };
}

// The app-wide resolver used by apiFetch.
export const resolveAuthTokens = createAuthTokenResolver({
  resolvePrivyTokens: resolvePrivyAuthTokens,
  getDecaneToken: () => (decaneTokenSource ? decaneTokenSource() : null),
  hasDecaneSource: () => decaneTokenSource !== null,
  getClerkToken: () => (clerkTokenSource ? clerkTokenSource() : null),
  refreshClerkToken: () => (clerkTokenRefresher ? clerkTokenRefresher() : Promise.resolve(null)),
});

/**
 * The current identity token, refreshing a cached Clerk token whose `exp` has
 * passed. A backgrounded tab throttles the bridge's refresh timer, so the
 * cached token can be dead by the time the user comes back and clicks or loads
 * data. This is the resolver every send and read uses; the alias stays for
 * callers that name the intent explicitly.
 */
export async function resolveFreshAuthTokens(
  identity: AuthIdentity = "current"
): Promise<AuthTokens> {
  return resolveAuthTokens(identity);
}
