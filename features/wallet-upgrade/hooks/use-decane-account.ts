"use client";

import { useSocialAuth, useSocialWallet } from "decane-connect-kit";

/**
 * The signed-in Decane account and the addresses of its Decane wallet, whichever wallet
 * the rest of the app is using. useAuthSession follows the wallet in use (so the app's
 * reads and sends agree); the move needs the Decane wallet's own, as that is where the
 * funds are being moved from.
 */
export function useDecaneAccount() {
  const { needsReconnect } = useSocialAuth();
  const { addresses } = useSocialWallet();
  return {
    authenticated: Boolean(addresses?.evm) && !needsReconnect,
    evmAddress: addresses?.evm ?? null,
    solanaAddress: addresses?.solana ?? null,
  };
}
