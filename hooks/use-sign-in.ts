"use client";

import { useSyncExternalStore } from "react";

// One sign-in modal for the whole app. Anything can open it from here; the
// host in the session providers draws it.
let open = false;
export type SignInMode = "default" | "decane";
let mode: SignInMode = "default";
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function openSignIn(): void {
  openSignInAs("default");
}

/** Opens the modal for a specific provider, used by the migration flow. */
export function openSignInAs(nextMode: SignInMode): void {
  if (open) return;
  mode = nextMode;
  open = true;
  emit();
}

export function closeSignIn(): void {
  if (!open) return;
  open = false;
  mode = "default";
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the sign-in modal is open. */
export function useSignInOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false
  );
}

/** Which provider the currently open modal should use. */
export function useSignInMode(): SignInMode {
  return useSyncExternalStore(
    subscribe,
    () => mode,
    () => "default"
  );
}
