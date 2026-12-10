"use client";

import { unwrap } from "@/lib/api/envelope";
import { peekDecaneAccessToken } from "@/lib/auth-token";

export interface LegacyWalletAddresses {
  evm: string | null;
  solana: string | null;
}

export interface UpgradeStatus {
  linked: boolean;
  /** The platform id this Clerk account carries, or null until linked. */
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

// Needs only the Clerk session (its cookie rides along), so plain fetch: the
// shared client would insist on a Decane token this call does not use.
export async function getUpgradeStatus(): Promise<UpgradeStatus> {
  const res = await fetch("/api/wallet-upgrade/status", { cache: "no-store" });
  return unwrap<UpgradeStatus>(res, "The wallet upgrade is unavailable.");
}

// Carries the Decane access token in its OWN header, never as the bearer: the
// Clerk session cookie rides along on this same request, and the route reads
// the bearer as the caller. Sending Decane there made the route verify a
// Clerk token as Decane and answer 401 for a genuine Decane holder.
export async function linkAccounts(): Promise<LinkResult> {
  const token = peekDecaneAccessToken();
  if (!token) throw new Error("Sign in to your current account first.");
  const res = await fetch("/api/wallet-upgrade/link", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-legacy-decane-authorization": `Bearer ${token}`,
    },
    body: "{}",
  });
  return unwrap<LinkResult>(res, "The wallet upgrade is unavailable.");
}

// For someone who never had an account here. Clerk session only.
export async function provisionAccount(): Promise<{ uid: string; created: boolean }> {
  const res = await fetch("/api/wallet-upgrade/provision", { method: "POST" });
  return unwrap<{ uid: string; created: boolean }>(res, "The wallet upgrade is unavailable.");
}
