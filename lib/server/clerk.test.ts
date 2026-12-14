import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const clerk = vi.hoisted(() => ({ verifyToken: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({ verifyToken: clerk.verifyToken }));

import {
  clerkConfigured,
  clerkWalletAddresses,
  verifyClerkAccessToken,
  verifyClerkUpgradeToken,
} from "@/lib/server/clerk";
import { accessTokenFromCookie, verifyAccessToken } from "@/lib/server/auth";

const UID = "6f1d2c1e-9c7a-4b7e-8a2f-0d3c4e5f6a7b";
const EVM = "0xabc0000000000000000000000000000000000001";
const SOL = "So1ana11111111111111111111111111111111111";

describe("clerk server verification", () => {
  beforeEach(() => {
    clerk.verifyToken.mockReset();
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_x");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_x");
    vi.stubEnv("CRYPTO_WALLET_API_URL", "http://crypto-wallet:8101");
    // Default: Clerk's user record lookup (uid resolution) finds nothing.
    // Individual tests override where resolution should succeed.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 }))
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is unconfigured without both keys", () => {
    vi.stubEnv("CLERK_SECRET_KEY", "");
    expect(clerkConfigured()).toBe(false);
  });

  it("keys claims on the platform uid, not Clerk's user id", async () => {
    clerk.verifyToken.mockResolvedValue({
      sub: "user_2abc",
      sid: "sess_1",
      iat: 10,
      exp: 20,
      uid: UID,
    });
    const claims = await verifyClerkAccessToken("token");
    expect(claims).toEqual({
      provider: "clerk",
      userId: UID,
      sessionId: "sess_1",
      issuedAt: 10,
      expiration: 20,
      providerSubject: "user_2abc",
    });
  });

  it("rejects an unmapped token (no uid claim, no external_id)", async () => {
    clerk.verifyToken.mockResolvedValue({ sub: "user_2abc", sid: "sess_1" });
    expect(await verifyClerkAccessToken("token")).toBeNull();
  });

  it("resolves the platform uid from Clerk's user record when the claim is absent", async () => {
    // A plain session/cookie token carries no uid, but the account is mapped:
    // external_id is the same claim the template would have delivered.
    clerk.verifyToken.mockResolvedValue({ sub: "user_9xyz", sid: "sess_1", iat: 10, exp: 20 });
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({ id: "user_9xyz", external_id: UID })
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await verifyClerkAccessToken("token")).toEqual({
      provider: "clerk",
      userId: UID,
      sessionId: "sess_1",
      issuedAt: 10,
      expiration: 20,
      providerSubject: "user_9xyz",
    });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.clerk.com/v1/users/user_9xyz");
  });

  it("allows an unmapped token only on the account-setup routes", async () => {
    clerk.verifyToken.mockResolvedValue({ sub: "user_2abc", sid: "sess_1" });
    expect(await verifyClerkUpgradeToken("token")).toEqual({
      clerkUserId: "user_2abc",
      uid: null,
    });
    clerk.verifyToken.mockResolvedValue({ sub: "user_2abc", sid: "sess_1", uid: UID });
    expect(await verifyClerkUpgradeToken("token")).toEqual({
      clerkUserId: "user_2abc",
      uid: UID,
    });
  });

  it("fails closed when verification throws", async () => {
    clerk.verifyToken.mockRejectedValue(new Error("bad signature"));
    expect(await verifyClerkAccessToken("token")).toBeNull();
  });

  it("enforces the authorized-party allowlist only when azp is present", async () => {
    vi.stubEnv("CLERK_AUTHORIZED_PARTIES", "https://app.example.com, https://www.example.com");
    clerk.verifyToken.mockResolvedValue({
      sub: "user_2abc",
      uid: UID,
      azp: "https://app.example.com",
    });
    await verifyClerkAccessToken("token");
    // Not passed to Clerk: >=3.11.1 rejects azp-less session tokens outright.
    expect(clerk.verifyToken).toHaveBeenCalledWith("token", { secretKey: "sk_test_x" });

    clerk.verifyToken.mockResolvedValue({
      sub: "user_2abc",
      uid: UID,
      azp: "https://evil.example",
    });
    expect(await verifyClerkAccessToken("token")).toBeNull();
  });

  it("accepts a signed token with no azp, as Clerk mints on navigations", async () => {
    vi.stubEnv("CLERK_AUTHORIZED_PARTIES", "https://app.example.com");
    clerk.verifyToken.mockResolvedValue({ sub: "user_2abc", uid: UID });
    expect(await verifyClerkAccessToken("token")).toMatchObject({
      provider: "clerk",
      userId: UID,
    });
  });

  it("the shared verifier accepts a Clerk cookie session", async () => {
    clerk.verifyToken.mockResolvedValue({ sub: "user_2abc", sid: "sess_2", uid: UID });
    const token = accessTokenFromCookie((name) => (name === "__session" ? "clerk-jwt" : undefined));
    expect(token).toBe("clerk-jwt");
    const claims = await verifyAccessToken(token!);
    expect(claims?.provider).toBe("clerk");
    expect(claims?.userId).toBe(UID);
  });
});

describe("clerk wallet addresses", () => {
  beforeEach(() => {
    vi.stubEnv("CRYPTO_WALLET_API_URL", "http://crypto-wallet:8101");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  // The real wallet-package shape (packages/wallet-package): a canonical
  // address per account plus one entry per network in `addresses`.
  const packageResponse = () =>
    Response.json({
      success: true,
      data: {
        package: {
          accounts: [
            {
              family: "evm",
              canonicalAddress: EVM,
              addresses: [{ address: EVM, networkId: "evm", isCanonical: true }],
            },
            {
              family: "solana",
              canonicalAddress: SOL,
              addresses: [{ address: SOL, networkId: "solana-mainnet", isCanonical: true }],
            },
          ],
        },
      },
    });

  it("reads the addresses from the caller's own package", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => packageResponse());
    vi.stubGlobal("fetch", fetchMock);
    expect(await clerkWalletAddresses("clerk-jwt")).toEqual({
      evmAddress: EVM,
      solanaAddress: SOL,
    });
    expect(fetchMock.mock.calls[0][0]).toBe("http://crypto-wallet:8101/wallets/me");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      headers: expect.objectContaining({ authorization: "Bearer clerk-jwt" }),
    });
  });

  it("falls back to the canonical address entry, then a legacy bare address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          success: true,
          data: {
            package: {
              accounts: [
                {
                  family: "evm",
                  addresses: [
                    { address: "0xother", networkId: "evm-other", isCanonical: false },
                    { address: EVM, networkId: "evm", isCanonical: true },
                  ],
                },
                { family: "solana", address: SOL },
              ],
            },
          },
        })
      )
    );
    expect(await clerkWalletAddresses("clerk-jwt")).toEqual({
      evmAddress: EVM,
      solanaAddress: SOL,
    });
  });

  it("mints a template token server-side when the caller sent a plain session token", async () => {
    const plain = `h.${btoa(JSON.stringify({ sid: "sess_9" }))}.s`;
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.startsWith("https://api.clerk.com/")) return Response.json({ jwt: "minted-jwt" });
      return packageResponse();
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await clerkWalletAddresses(plain)).toEqual({
      evmAddress: EVM,
      solanaAddress: SOL,
    });
    const walletCall = fetchMock.mock.calls.find(([url]) => String(url).includes("crypto-wallet"));
    expect(walletCall?.[1]).toMatchObject({
      headers: expect.objectContaining({ authorization: "Bearer minted-jwt" }),
    });
  });

  it("an account with no wallet yet has null addresses, not a failed identity", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 404 }))
    );
    expect(await clerkWalletAddresses("clerk-jwt")).toEqual({
      evmAddress: null,
      solanaAddress: null,
    });
  });

  it("an outage is a null identity, never a half-identified caller", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 502 }))
    );
    expect(await clerkWalletAddresses("clerk-jwt")).toBeNull();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new Error("network")))
    );
    expect(await clerkWalletAddresses("clerk-jwt")).toBeNull();
  });

  it("is unconfigured without the wallet service address", async () => {
    vi.stubEnv("CRYPTO_WALLET_API_URL", "");
    expect(await clerkWalletAddresses("clerk-jwt")).toBeNull();
  });
});
