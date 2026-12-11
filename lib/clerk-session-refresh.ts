"use client";

import { decodeClerkUserId } from "@/lib/clerk-user-id";

export interface MappedSessionToken {
  token: string;
  uid: string;
}

type RefreshToken = (options: { skipCache: boolean }) => Promise<string | null>;

// Link/provision writes the account's external id AFTER the current session
// token was issued. Only a refreshed token carries the resulting uid claim,
// and the write can take a moment to become visible. Never switch the app to
// the new identity until this returns a mapped token.
export async function waitForMappedSessionToken(
  getToken: RefreshToken,
  attempts = 12,
  intervalMs = 1_000
): Promise<MappedSessionToken | null> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const token = await getToken({ skipCache: true });
      const uid = token ? decodeClerkUserId(token) : null;
      if (token && uid) return { token, uid };
    } catch {
      // Token refresh can fail transiently; the remaining attempts may succeed.
    }
    if (attempt + 1 < attempts && intervalMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
  return null;
}
