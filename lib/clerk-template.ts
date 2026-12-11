// The Clerk JWT template that carries the platform uid.
//
// Clerk session tokens do not include a user's `external_id` unless the
// instance is configured to expose it. This template does that with the
// `uid` claim on every instance, without depending on custom session-claim
// settings that only some Clerk plans expose. Tokens minted from it are signed
// by the same Clerk keys, carry the same issuer and authorized party, and are
// verified by the same backend code.
//
// The template is created once per Clerk instance (name `worldstreet`, claims
// `{ "uid": "{{user.external_id}}" }`).
export const CLERK_JWT_TEMPLATE = "worldstreet";

export interface ClerkTokenOptions {
  template?: string;
  skipCache?: boolean;
}

export type ClerkTokenGetter = (options?: ClerkTokenOptions) => Promise<string | null>;

/**
 * Mints a Clerk session token that carries the platform uid, falling back to a
 * plain session token when the instance has no such template (local dev on a
 * fresh instance). The fallback is still a real Clerk token; it just lacks
 * `uid`, so the setup gate keeps treating that account as not migrated yet
 * until the template exists — never as a different user.
 */
export async function getPlatformToken(
  getToken: ClerkTokenGetter,
  options: ClerkTokenOptions = {}
): Promise<string | null> {
  try {
    const token = await getToken({ ...options, template: CLERK_JWT_TEMPLATE });
    if (token) return token;
  } catch {
    // Missing/invalid template on this instance; fall through to the default.
  }
  return getToken(options);
}
