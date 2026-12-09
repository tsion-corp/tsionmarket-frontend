"use client";

import { useSyncExternalStore } from "react";

/**
 * The Clerk session as the app's plain modules can read it.
 *
 * useAuthSession and useCustomWallet must work on routes where ClerkProvider
 * is not mounted (Clerk's hooks throw there), so the bridge inside ClerkScope
 * publishes the session here instead: a tiny store, the same shape as the
 * custom-wallet session store.
 *
 * `uid` is the PLATFORM id (the token's `uid` claim), and is null until the
 * account is linked/provisioned — an unmapped Clerk session must not drive
 * the app, so every consumer treats null as "no Clerk session".
 */
export interface ClerkSessionState {
  /** Clerk has finished hydrating (false while its SDK loads). */
  loaded: boolean;
  uid: string | null;
  signOut: (() => Promise<void>) | null;
}

const SIGNED_OUT: ClerkSessionState = { loaded: false, uid: null, signOut: null };

let current: ClerkSessionState = SIGNED_OUT;
const listeners = new Set<() => void>();

export const getClerkSession = (): ClerkSessionState => current;

export function setClerkSession(next: ClerkSessionState): void {
  if (
    current.loaded === next.loaded &&
    current.uid === next.uid &&
    current.signOut === next.signOut
  ) {
    return;
  }
  current = next;
  listeners.forEach((listener) => listener());
}

export function subscribeClerkSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useClerkSession(): ClerkSessionState {
  return useSyncExternalStore(subscribeClerkSession, getClerkSession, () => SIGNED_OUT);
}
