import "server-only";

import { fetchActivity, type ActivityItem } from "@/lib/server/activity";
import { forwardMigration } from "@/lib/server/migration";

/** Deeper than a feed page: this is the whole readable history. */
export const LEGACY_ACTIVITY_LIMIT = 200;

export interface LegacyActivitySnapshot {
  items: ActivityItem[];
  capturedAt: string;
}

interface ClerkStatusBody {
  data?: {
    linked?: unknown;
    legacy?: { evm?: unknown; solana?: unknown } | null;
  } | null;
}

/**
 * The old wallet's history for a Clerk account.
 *
 * The stored snapshot endpoint only verifies Decane tokens, and a Clerk
 * session has no Decane token to send. The Clerk link does record the wallets
 * this account moved from, so read those addresses from the link status and
 * sweep them here. Nothing is written: the old wallet stops changing once the
 * move is done, `fetchActivity` caches the sweep for five minutes, and the
 * client holds the answer for the session.
 *
 * Null when the account was never linked, has no old wallet, or either read
 * fails. The feed then shows only the current wallet, which is the safe
 * answer.
 */
export async function clerkLegacyActivity(
  authorization: string
): Promise<LegacyActivitySnapshot | null> {
  try {
    const status = await forwardMigration("/clerk/status", {
      method: "GET",
      headers: { authorization },
    });
    if (!status.ok) return null;
    const body = (await status.json().catch(() => null)) as ClerkStatusBody | null;
    const legacy = body?.data?.legacy;
    if (body?.data?.linked !== true || !legacy) return null;

    const evm = typeof legacy.evm === "string" && legacy.evm !== "" ? legacy.evm : undefined;
    const solana =
      typeof legacy.solana === "string" && legacy.solana !== "" ? legacy.solana : undefined;
    if (!evm && !solana) return null;

    const read = await fetchActivity(evm, solana, LEGACY_ACTIVITY_LIMIT);
    return {
      items: read.items.map((item) => ({ ...item, legacy: true })),
      capturedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
