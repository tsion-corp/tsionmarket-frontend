import { describe, expect, it, vi } from "vitest";
import { createAuthTokenResolver } from "@/lib/auth-token";

const PRIVY = { accessToken: "privy-access", idToken: "privy-id" };
const NONE = { accessToken: null, idToken: null };

describe("createAuthTokenResolver", () => {
  it("prefers the Decane token for the current identity when both sessions are live", async () => {
    const resolvePrivyTokens = vi.fn(async () => PRIVY);
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens,
      getDecaneToken: () => "decane-access",
      hasDecaneSource: () => true,
      getClerkToken: () => null,
    });

    await expect(resolve()).resolves.toEqual({ accessToken: "decane-access", idToken: null });
    expect(resolvePrivyTokens).not.toHaveBeenCalled();
  });

  it("prefers a live Clerk token over Decane for the current identity", async () => {
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken: () => "decane-access",
      hasDecaneSource: () => true,
      getClerkToken: () => "clerk-access",
    });

    await expect(resolve()).resolves.toEqual({ accessToken: "clerk-access", idToken: null });
  });

  it("refreshes an expired cached Clerk token instead of sending it", async () => {
    const expired = `h.${btoa(
      JSON.stringify({ uid: "u1", exp: Math.floor(Date.now() / 1000) - 30 })
    )}.s`;
    const refreshClerkToken = vi.fn(async () => "fresh-clerk-access");
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken: () => null,
      hasDecaneSource: () => true,
      getClerkToken: () => expired,
      refreshClerkToken,
    });

    await expect(resolve()).resolves.toEqual({ accessToken: "fresh-clerk-access", idToken: null });
    expect(refreshClerkToken).toHaveBeenCalledOnce();
  });

  it("yields no token when an expired Clerk token cannot be refreshed", async () => {
    const expired = `h.${btoa(
      JSON.stringify({ uid: "u1", exp: Math.floor(Date.now() / 1000) - 30 })
    )}.s`;
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken: () => null,
      hasDecaneSource: () => true,
      getClerkToken: () => expired,
      refreshClerkToken: async () => null,
    });

    await expect(resolve()).resolves.toEqual(NONE);
  });

  it("falls through to Decane while the Clerk bridge has no mapped token yet", async () => {
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken: () => "decane-access",
      hasDecaneSource: () => true,
      getClerkToken: () => null,
    });

    await expect(resolve()).resolves.toEqual({ accessToken: "decane-access", idToken: null });
  });

  it("yields no token for the current identity when Decane is mounted but signed out", async () => {
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken: () => null,
      hasDecaneSource: () => true,
      getClerkToken: () => null,
    });

    await expect(resolve("current")).resolves.toEqual(NONE);
  });

  it("falls back to Privy for the current identity when no Decane source is registered", async () => {
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken: () => null,
      hasDecaneSource: () => false,
      getClerkToken: () => null,
    });

    await expect(resolve()).resolves.toEqual(PRIVY);
  });

  it("returns only Privy tokens for the legacy identity, ignoring Decane and Clerk", async () => {
    const getDecaneToken = vi.fn(() => "decane-access");
    const getClerkToken = vi.fn(() => "clerk-access");
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => PRIVY,
      getDecaneToken,
      hasDecaneSource: () => true,
      getClerkToken,
    });

    await expect(resolve("legacy")).resolves.toEqual(PRIVY);
    expect(getDecaneToken).not.toHaveBeenCalled();
    expect(getClerkToken).not.toHaveBeenCalled();
  });

  it("yields no token for the legacy identity without a Privy session", async () => {
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => NONE,
      getDecaneToken: () => "decane-access",
      hasDecaneSource: () => true,
      getClerkToken: () => null,
    });

    await expect(resolve("legacy")).resolves.toEqual(NONE);
  });

  it("treats a throwing Privy resolver as signed out instead of failing the call", async () => {
    const resolve = createAuthTokenResolver({
      resolvePrivyTokens: async () => {
        throw new Error("PrivyProvider not mounted");
      },
      getDecaneToken: () => null,
      hasDecaneSource: () => false,
      getClerkToken: () => null,
    });

    await expect(resolve()).resolves.toEqual(NONE);
    await expect(resolve("legacy")).resolves.toEqual(NONE);
  });
});
