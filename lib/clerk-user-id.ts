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
export function decodeClerkUserId(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const json = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as {
      uid?: unknown;
    };
    return typeof json.uid === "string" && json.uid !== "" ? json.uid : null;
  } catch {
    return null;
  }
}
