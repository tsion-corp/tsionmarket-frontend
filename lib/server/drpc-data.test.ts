import { afterEach, describe, expect, it, vi } from "vitest";

// The Data API returns one row per held token, with decimals, an optional
// contract and an optional price/icon. Native balances are a separate
// standard JSON-RPC read, so a wallet whose only asset is gas still shows it.
function stubRpcAndData(holdings: unknown[]) {
  const seen: { url: string; body?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : (input as URL).href;
      seen.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
      const ok = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      if (url.includes("/lambda/")) return ok({ data: { assets: holdings } });
      return ok({ jsonrpc: "2.0", id: 1, result: "0x16345785d8a0000" });
    })
  );
  return seen;
}

const WALLET = "0x1111111111111111111111111111111111111111";

describe("dRPC Data API holdings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("returns null when no key is configured, so the caller keeps its fallback", async () => {
    vi.stubEnv("DRPC_API_KEY", "");
    const { evmHoldings } = await import("./drpc-data");
    expect(await evmHoldings(WALLET, ["base-mainnet"])).toBeNull();
  });

  it("decodes token rows and reads native gas through JSON-RPC", async () => {
    vi.stubEnv("DRPC_API_KEY", "drpc-key");
    stubRpcAndData([
      {
        chain_id: "base",
        asset_type: "token",
        attributes: {
          token_symbol: "USDC",
          contract_address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          decimals: 6,
          amount_string: "1066552",
          price_usd: 0.99,
          icon_url: "https://example.test/usdc.webp",
        },
      },
      // A DeFi position is not a movable token and must be dropped.
      { chain_id: "base", asset_type: "lp", attributes: { amount_string: "1" } },
    ]);
    const { evmHoldings } = await import("./drpc-data");
    const read = await evmHoldings(WALLET, ["base-mainnet"]);
    expect(read).not.toBeNull();
    const base = read!.holdings.filter((h) => h.network === "base-mainnet");
    const usdc = base.find((h) => h.symbol === "USDC");
    expect(usdc?.amountRaw).toBe("1066552");
    expect(usdc?.priceUsd).toBeCloseTo(0.99);
    expect(usdc?.iconUrl).toContain("usdc.webp");
    // 0x16345785d8a0000 = 100000000000000000 wei = 0.1 ETH, as raw units.
    const native = base.find((h) => h.contractAddress === null);
    expect(native?.amountRaw).toBe("100000000000000000");
    expect(read!.missing).toEqual([]);
  });

  it("names a chain whose Data API read failed instead of silently dropping it", async () => {
    vi.stubEnv("DRPC_API_KEY", "drpc-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/lambda/")) {
          return new Response("rate limited", { status: 429 });
        }
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x0" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    const { evmHoldings } = await import("./drpc-data");
    const read = await evmHoldings(WALLET, ["base-mainnet"]);
    expect(read?.missing).toContain("base-mainnet");
  });

  it("maps an app network with no Data API chain to nothing rather than failing", async () => {
    vi.stubEnv("DRPC_API_KEY", "drpc-key");
    stubRpcAndData([]);
    const { evmHoldings } = await import("./drpc-data");
    const read = await evmHoldings(WALLET, ["mythos-mainnet"]);
    expect(read?.holdings).toEqual([]);
  });
});

describe("Solana holdings fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("reads SOL and SPL balances through standard Solana RPC when the Data API is over quota", async () => {
    vi.stubEnv("DRPC_API_KEY", "drpc-key");
    vi.stubEnv("HELIUS_API_KEY", "helius-key");
    vi.stubEnv("HELIUS_API_KEY_FALLBACK", "");
    const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : (input as URL).href;
        const ok = (body: unknown) =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        if (url.includes("/lambda/v1/")) {
          return new Response('{"message":"User balance exceeded","code":10}', { status: 403 });
        }
        const body = JSON.parse(String(init?.body)) as {
          method: string;
          params: unknown[];
        };
        if (body.method === "getBalance") {
          return ok({ jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value: 2_000_000_000 } });
        }
        if (body.method === "getTokenAccountsByOwner") {
          const filter = body.params[1] as { programId?: string };
          if (filter.programId === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA") {
            return ok({
              jsonrpc: "2.0",
              id: 1,
              result: {
                value: [
                  {
                    account: {
                      data: {
                        parsed: {
                          info: {
                            mint: USDC_MINT,
                            tokenAmount: { amount: "1066552", decimals: 6 },
                          },
                        },
                      },
                    },
                  },
                ],
              },
            });
          }
          return ok({ jsonrpc: "2.0", id: 1, result: { value: [] } });
        }
        return ok({});
      })
    );
    const { solanaHoldings } = await import("./drpc-data");
    const holdings = await solanaHoldings("So1anaWa11etAddress111111111111111111111111");
    expect(holdings).toEqual([
      expect.objectContaining({
        network: "solana-mainnet",
        contractAddress: null,
        amountRaw: "2000000000",
        decimals: 9,
      }),
      expect.objectContaining({
        network: "solana-mainnet",
        contractAddress: USDC_MINT.toLowerCase(),
        amountRaw: "1066552",
        decimals: 6,
      }),
    ]);
  });
});
