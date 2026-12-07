import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { setClerkSession } from "@/lib/clerk-session";
import { useAuthSession } from "@/hooks/use-auth-session";

const decane = vi.hoisted(() => ({
  disconnect: vi.fn(async () => {}),
  state: {
    addresses: null as { evm: string; solana: string } | null,
    needsReconnect: false,
    profile: null as null | { name?: string; email?: string },
  },
}));

vi.mock("decane-connect-kit", () => ({
  useSocialAuth: () => ({ ...decane.state, disconnect: decane.disconnect }),
  useSocialWallet: () => ({ getAccessToken: () => null }),
}));

const custom = vi.hoisted(() => ({
  state: {
    kind: "decane" as "decane" | "custom",
    signer: null,
    addresses: null as { evm: string | null; solana: string | null } | null,
    status: "off" as "off" | "loading" | "locked" | "ready",
  },
}));

vi.mock("@/hooks/use-custom-wallet", () => ({
  useCustomWallet: () => custom.state,
}));

const UID = "6f1d2c1e-9c7a-4b7e-8a2f-0d3c4e5f6a7b";
const EVM = "0xabc0000000000000000000000000000000000001";

describe("useAuthSession Clerk mode", () => {
  beforeEach(() => {
    decane.state.addresses = null;
    decane.state.needsReconnect = false;
    custom.state = { kind: "decane", signer: null, addresses: null, status: "off" };
    setClerkSession({ loaded: false, uid: null, signOut: null });
  });

  afterEach(() => {
    setClerkSession({ loaded: false, uid: null, signOut: null });
    vi.clearAllMocks();
  });

  it("stays on Decane when there is no Clerk session", () => {
    const { result } = renderHook(() => useAuthSession());
    expect(result.current.authenticated).toBe(false);
    expect(result.current.userId).toBeNull();
  });

  it("a mapped Clerk session drives the app with the self-custody wallet", () => {
    custom.state = {
      kind: "custom",
      signer: null,
      addresses: { evm: EVM, solana: null },
      status: "ready",
    };
    act(() => setClerkSession({ loaded: true, uid: UID, signOut: async () => {} }));
    const { result } = renderHook(() => useAuthSession());
    expect(result.current.ready).toBe(true);
    expect(result.current.authenticated).toBe(true);
    expect(result.current.userId).toBe(UID);
    expect(result.current.evmAddress).toBe(EVM);
  });

  it("an UNMAPPED Clerk session (mid-upgrade) does not take over", () => {
    act(() => setClerkSession({ loaded: true, uid: null, signOut: null }));
    const { result } = renderHook(() => useAuthSession());
    expect(result.current.authenticated).toBe(false);
    expect(result.current.userId).toBeNull();
  });

  it("logout signs the Clerk session out, not Decane", async () => {
    const signOut = vi.fn(async () => {});
    act(() => setClerkSession({ loaded: true, uid: UID, signOut }));
    const { result } = renderHook(() => useAuthSession());
    await act(() => result.current.logout());
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(decane.disconnect).not.toHaveBeenCalled();
  });

  it("a Clerk session with no wallet loaded yet is authenticated with no addresses", () => {
    act(() => setClerkSession({ loaded: true, uid: UID, signOut: async () => {} }));
    const { result } = renderHook(() => useAuthSession());
    expect(result.current.authenticated).toBe(true);
    expect(result.current.evmAddress).toBeNull();
  });
});
