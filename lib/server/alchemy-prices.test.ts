import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPrices } from "@/lib/server/alchemy";

// DefiLlama answers with a price for each CoinGecko id it was asked for.
function llamaReply(url: string) {
  const ids = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "").split(",");
  return new Response(
    JSON.stringify({
      coins: Object.fromEntries(
        ids.filter(Boolean).map((id) => [id, { price: 1, confidence: 0.99 }])
      ),
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

describe("fetchPrices", () => {
  const calls: string[] = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        return llamaReply(url);
      })
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("prices known symbols from the DefiLlama feed in one request", async () => {
    const prices = await fetchPrices(["ETH", "SOL", "USDC"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("coins.llama.fi");
    expect(decodeURIComponent(calls[0])).toContain("coingecko:ethereum");
    expect(prices).toEqual(
      expect.arrayContaining([
        { symbol: "ETH", priceUsd: 1 },
        { symbol: "SOL", priceUsd: 1 },
        { symbol: "USDC", priceUsd: 1 },
      ])
    );
  });

  it("leaves out a symbol the feed cannot price rather than reporting zero", async () => {
    const prices = await fetchPrices(["ETH", "NOTACOIN"]);
    expect(prices.map((p) => p.symbol)).toEqual(["ETH"]);
  });
});
