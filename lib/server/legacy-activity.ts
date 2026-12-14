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

interface StoredSnapshotBody {
  data?: { items?: unknown; capturedAt?: unknown } | null;
}

/**
 * The old (Decane) wallet's history for a Clerk account.
 *
 * The snapshot captured under the account is read first: it is keyed on the
 * same uid a Clerk session carries, and it holds the whole history taken
 * after the move. When there is none, the Clerk link still records the wallet
 * this account held at Decane before the move, and only those addresses are
 * read here — not the Privy-era links. The old wallet stops changing once the
 * move is done, so that fallback sweep is cheap: `fetchActivity` caches it for
 * five minutes and the client holds the answer for the session.
 *
 * Null when the account was never linked, has no old wallet, or the reads
 * fail. The feed then shows only the current wallet, which is the safe
 * answer.
 */
export async function clerkLegacyActivity(
  authorization: string
): Promise<LegacyActivitySnapshot | null> {
  try {
    const stored = await storedLegacyActivity(authorization);
    if (stored) return stored;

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

/** The snapshot already kept under this account, if a capture landed. */
async function storedLegacyActivity(authorization: string): Promise<LegacyActivitySnapshot | null> {
  try {
    const res = await forwardMigration("/legacy-activity", {
      method: "GET",
      headers: { authorization },
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as StoredSnapshotBody | null;
    const data = body?.data;
    if (!data || !Array.isArray(data.items) || data.items.length === 0) return null;
    return {
      items: data.items as ActivityItem[],
      capturedAt: typeof data.capturedAt === "string" ? data.capturedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
