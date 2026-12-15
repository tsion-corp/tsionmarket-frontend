"use client";

import { useSyncExternalStore } from "react";

// Wallet-upgrade completion (old Decane wallet → new self-custody wallet),
// keyed by the platform account id. Once the old wallet is empty and the
// upgrade is done, the sidebar no longer needs to advertise the Legacy Wallet;
// the account menu keeps the page reachable for anything left behind.
const WALLET_UPGRADE_DONE_PREFIX = "ws.walletUpgradeDone:";

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function keyFor(uid: string | null | undefined): string | null {
  const id = uid?.trim().toLowerCase();
  return id ? `${WALLET_UPGRADE_DONE_PREFIX}${id}` : null;
}

export function markWalletUpgradeDone(uid: string | null | undefined): void {
  const key = keyFor(uid);
  if (!key) return;
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Storage refused (private mode, quota). The entry simply shows once more.
  }
  notify();
}

export function clearWalletUpgradeDone(uid: string | null | undefined): void {
  const key = keyFor(uid);
  if (!key) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing was stored to clear.
  }
  notify();
}

export function isWalletUpgradeDone(uid: string | null | undefined): boolean {
  const key = keyFor(uid);
  if (!key || typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useWalletUpgradeDone(uid: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isWalletUpgradeDone(uid),
    () => false
  );
}
