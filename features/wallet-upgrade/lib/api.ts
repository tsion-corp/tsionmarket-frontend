"use client";

import { unwrap } from "@/lib/api/envelope";
import { createServiceClient } from "@/lib/api/service";
import { peekDecaneAccessToken } from "@/lib/auth-token";
import { LegacySessionError } from "@/lib/errors";

const upgrade = createServiceClient("/api/wallet-upgrade", "The wallet upgrade is unavailable.");

// useAuth().getToken, passed by the upgrade page. The app-wide token bridge
// deliberately hides an unmapped session, but these three calls are exactly
// where such a session is valid, so they take the fresh token directly.
type SessionTokenSource = () => Promise<string | null>;

async function sessionHeaders(getToken?: SessionTokenSource): Promise<Record<string, string>> {
  const token = getToken ? await getToken() : null;
  return token ? { "x-clerk-authorization": `Bearer ${token}` } : {};
}

export interface LegacyWalletAddresses {
  evm: string | null;
  solana: string | null;
}

export interface UpgradeStatus {
  linked: boolean;
  /** The platform id this account carries, or null until linked. */
  uid: string | null;
  /** How the account got its id: joined to an old account, or set up fresh. */
  method: "decane_proof" | "new_user" | null;
  legacy: LegacyWalletAddresses | null;
}

export interface LinkResult {
  linked: true;
  uid: string;
  legacy: LegacyWalletAddresses;
  linkedAt: string;
}

export const UPGRADE_STATUS_KEY = ["walletUpgradeStatus"] as const;

export async function getUpgradeStatus(getToken?: SessionTokenSource): Promise<UpgradeStatus> {
  const res = await fetch("/api/wallet-upgrade/status", {
    cache: "no-store",
    credentials: "same-origin",
    headers: await sessionHeaders(getToken),
  });
  return unwrap<UpgradeStatus>(res, "The wallet upgrade is unavailable.");
}

export async function linkAccounts(getToken?: SessionTokenSource): Promise<LinkResult> {
  // The old-account proof travels in its own header: the shared client's
  // bearer resolves to the new session when one is live. The kit's token can
  // be briefly null while it rotates/hydrates, so wait for it rather than
  // firing a request the route can only refuse.
  const deadline = Date.now() + 4_000;
  let decane = peekDecaneAccessToken();
  while (!decane && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    decane = peekDecaneAccessToken();
  }
  if (!decane) throw new LegacySessionError();
  return upgrade.post<LinkResult>("/link", undefined, {
    headers: {
      "x-legacy-decane-authorization": `Bearer ${decane}`,
      ...(await sessionHeaders(getToken)),
    },
  });
}

// For someone who never had an account here.
export async function provisionAccount(
  getToken?: SessionTokenSource
): Promise<{ uid: string; created: boolean }> {
  const res = await fetch("/api/wallet-upgrade/provision", {
    method: "POST",
    credentials: "same-origin",
    headers: await sessionHeaders(getToken),
  });
  return unwrap<{ uid: string; created: boolean }>(res, "The wallet upgrade is unavailable.");
}
