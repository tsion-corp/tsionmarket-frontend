// The signed-in account's PLATFORM id on a Clerk session.
//
// Clerk's own id is `sub` (user_…); the platform uid rides in the `uid` claim,
// delivered from the Clerk user's external_id by the migration service's
// link/provision. A session without it belongs to an account that has not
// been set up yet — it must not drive the app (every backend service rejects
// it), so the token bridge and the session seam both check this first.
//
// Decoded, never verified: this is the browser reading its own token to know
// what to ask for. Anything of consequence is verified server-side.
function decodeClerkPayload(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function decodeClerkUserId(token: string): string | null {
  const uid = decodeClerkPayload(token)?.uid;
  return typeof uid === "string" && uid !== "" ? uid : null;
}

/**
 * When the token dies, in epoch milliseconds, or null when it carries no
 * `exp`. The bridge needs this because Clerk's SDK can hand back its cached
 * template token after that token has already expired; publishing it would
 * send a dead credential on every request until the SDK session rotated.
 */
export function decodeClerkExpiry(token: string): number | null {
  const exp = decodeClerkPayload(token)?.exp;
  return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
}
