import { describe, expect, it } from "vitest";
import {
  BUY_ORIGIN,
  DEFAULT_BUY_CHAIN_ID,
  buyableSymbols,
  defaultRouteForSymbol,
  displayNetwork,
  displaySymbol,
  holdingMatchesSymbol,
  isBuyable,
  isOfferable,
  routesForSymbol,
  sortRoutes,
  toBuyRoutes,
  type BuyRoute,
} from "@/lib/buy";

const BASE = DEFAULT_BUY_CHAIN_ID; // 8453
const ARBITRUM = 42161;
const POLYGON = 137;
const SOLANA = 792703809;
const BITCOIN = 8253038;
const XRP = 1440000;

function route(overrides: Partial<BuyRoute>): BuyRoute {
  return {
    destinationChainId: BASE,
    chainName: "Base",
    asset: "0xtoken",
    symbol: "ETH",
    decimals: 18,
    logoUrl: null,
    ...overrides,
  };
}

const SOL_MINT = "So11111111111111111111111111111111111111112";

// ETH on three chains, USDT on two, cbBTC on Base, WIF on Solana (an SPL token),
// SOL on both Solana (native, which Dextopus can't deliver) and Base (a wrapped
// ERC-20), plus BTC and XRP that only route to chains we hold no wallet for.
const DESTINATIONS: BuyRoute[] = [
  route({ symbol: "ETH", destinationChainId: ARBITRUM, chainName: "Arbitrum" }),
  route({ symbol: "ETH", destinationChainId: BASE, chainName: "Base" }),
  route({ symbol: "ETH", destinationChainId: POLYGON, chainName: "Polygon" }),
  route({ symbol: "USDT", destinationChainId: POLYGON, chainName: "Polygon", decimals: 6 }),
  route({ symbol: "USDT", destinationChainId: ARBITRUM, chainName: "Arbitrum", decimals: 6 }),
  route({ symbol: "cbBTC", destinationChainId: BASE, chainName: "Base", decimals: 8 }),
  route({ symbol: "WIF", destinationChainId: SOLANA, chainName: "solana", decimals: 6 }),
  route({
    symbol: "SOL",
    destinationChainId: SOLANA,
    chainName: "solana",
    decimals: 9,
    asset: SOL_MINT,
  }),
  route({
    symbol: "SOL",
    destinationChainId: BASE,
    chainName: "Base",
    decimals: 9,
    asset: "0x3119",
  }),
  route({ symbol: "BTC", destinationChainId: BITCOIN, chainName: "bitcoin", decimals: 8 }),
  route({ symbol: "XRP", destinationChainId: XRP, chainName: "xrp", decimals: 6 }),
];

describe("BUY_ORIGIN", () => {
  it("is USDC on Base with 6 decimals", () => {
    expect(BUY_ORIGIN.chainId).toBe(8453);
    expect(BUY_ORIGIN.decimals).toBe(6);
    expect(BUY_ORIGIN.asset.toLowerCase()).toBe("0x833589fcd6edb6e08f4c7c32d4f71b54bda02913");
  });
});

describe("toBuyRoutes", () => {
  it("keeps all valid destinations from the provider envelope", () => {
    const routes = toBuyRoutes({
      success: true,
      destinations: [
        { destinationChainId: 8453, blockchain: "base", currency: "0xAAA", symbol: "AAA" },
        { destinationChainId: 1, blockchain: "ethereum", currency: "0xBBB", symbol: "BBB" },
      ],
    });
    expect(routes.map((item) => item.symbol)).toEqual(["AAA", "BBB"]);
  });

  it("unwraps nested data and normalizes numeric catalog fields", () => {
    expect(
      toBuyRoutes({
        data: {
          destinations: [
            {
              destinationChainId: "8453",
              blockchain: " base ",
              currency: " 0xAAA ",
              symbol: " aaa ",
              decimals: "6",
            },
          ],
        },
      })
    ).toEqual([
      {
        destinationChainId: 8453,
        chainName: "base",
        asset: "0xAAA",
        symbol: "aaa",
        decimals: 6,
        logoUrl: null,
      },
    ]);
  });

  it("deduplicates the same destination returned twice", () => {
    const row = { destinationChainId: 8453, currency: "0xAAA", symbol: "AAA" };
    expect(toBuyRoutes({ destinations: [row, row] })).toHaveLength(1);
  });
});

describe("isOfferable", () => {
  // Requested off the desk on 2026-09-07: PENGU on Abstract only. PENGU on
  // Solana stays, so this is a route exclusion, not a symbol one; holdings of
  // PENGU on Abstract remain visible and sell as before.
  it("excludes PENGU on Abstract and keeps PENGU on Solana", () => {
    expect(
      isOfferable(route({ symbol: "PENGU", chainName: "abstract", destinationChainId: 2741 }))
    ).toBe(false);
    expect(
      isOfferable(route({ symbol: "PENGU", chainName: "solana", destinationChainId: SOLANA }))
    ).toBe(true);
  });

  it("allows supported chains (EVM and Solana)", () => {
    expect(isOfferable(route({ chainName: "Ethereum", destinationChainId: 1 }))).toBe(true);
    expect(isOfferable(route({ chainName: "Arbitrum", destinationChainId: ARBITRUM }))).toBe(true);
    expect(
      isOfferable(route({ symbol: "WIF", chainName: "solana", destinationChainId: SOLANA }))
    ).toBe(true);
  });

  it("allows the chains added after live verification against Alchemy", () => {
    expect(isOfferable(route({ symbol: "BNB", chainName: "bsc", destinationChainId: 56 }))).toBe(
      true
    );
    expect(
      isOfferable(route({ symbol: "USDC", chainName: "berachain", destinationChainId: 80094 }))
    ).toBe(true);
  });

  it("rejects unsupported chains and ones we hold no wallet for", () => {
    expect(
      isOfferable(route({ symbol: "BTC", chainName: "bitcoin", destinationChainId: BITCOIN }))
    ).toBe(false);
    expect(isOfferable(route({ symbol: "XRP", chainName: "xrp", destinationChainId: XRP }))).toBe(
      false
    );
    // Not confirmed live against Alchemy, so left out along with the other
    // unconfirmed Dextopus labels (see the comment above SUPPORTED_CHAINS).
    expect(
      isOfferable(route({ symbol: "ETH", chainName: "morph", destinationChainId: 2818 }))
    ).toBe(false);
  });

  it("offers SOL on Solana but not the Base wrapper", () => {
    // An ERC-20 "SOL" on Base is not native SOL, so it stays excluded. Solana
    // itself is offerable: the catalog advertises it under the wSOL mint, which
    // the quote endpoint rejects, and settlementAddress re-addresses it to the
    // system program — verified live, $3 -> 0.0396 SOL.
    expect(isOfferable(route({ symbol: "SOL", chainName: "Base", destinationChainId: BASE }))).toBe(
      false
    );
    expect(
      isOfferable(
        route({ symbol: "SOL", chainName: "solana", destinationChainId: SOLANA, asset: SOL_MINT })
      )
    ).toBe(true);
  });
});

describe("routesForSymbol", () => {
  it("returns every deliverable chain for a symbol, Base first", () => {
    const routes = routesForSymbol(DESTINATIONS, "ETH");
    expect(routes.map((r) => r.chainName)).toEqual(["Base", "Arbitrum", "Polygon"]);
  });

  it("orders non-Base chains alphabetically when Base is absent", () => {
    const routes = routesForSymbol(DESTINATIONS, "USDT");
    expect(routes.map((r) => r.chainName)).toEqual(["Arbitrum", "Polygon"]);
  });

  it("offers SOL only on Solana, never the Base wrapper", () => {
    const routes = routesForSymbol(DESTINATIONS, "SOL");
    expect(routes).toHaveLength(1);
    expect(routes[0].destinationChainId).toBe(SOLANA);
  });

  it("resolves BTC through its alias to cbBTC on Base", () => {
    const routes = routesForSymbol(DESTINATIONS, "BTC");
    expect(routes).toHaveLength(1);
    expect(routes[0].chainName).toBe("Base");
    expect(routes[0].symbol).toBe("cbBTC");
  });

  it("offers nothing for a coin that only routes to a non-deliverable chain", () => {
    expect(routesForSymbol(DESTINATIONS, "XRP")).toEqual([]);
  });

  it("returns a single route for a symbol tied to one chain", () => {
    const routes = routesForSymbol(DESTINATIONS, "WIF");
    expect(routes).toHaveLength(1);
    expect(routes[0].destinationChainId).toBe(SOLANA);
  });

  it("returns nothing for an unknown symbol", () => {
    expect(routesForSymbol(DESTINATIONS, "DOGE")).toEqual([]);
  });
});

describe("defaultRouteForSymbol", () => {
  it("picks Base when the symbol is on several chains", () => {
    expect(defaultRouteForSymbol(DESTINATIONS, "ETH")?.destinationChainId).toBe(BASE);
  });

  it("picks the only chain for a single-chain symbol", () => {
    expect(defaultRouteForSymbol(DESTINATIONS, "cbBTC")?.destinationChainId).toBe(BASE);
    expect(defaultRouteForSymbol(DESTINATIONS, "WIF")?.destinationChainId).toBe(SOLANA);
  });

  it("is null for a non-offerable symbol", () => {
    expect(defaultRouteForSymbol(DESTINATIONS, "XRP")).toBeNull();
    expect(defaultRouteForSymbol(DESTINATIONS, "DOGE")).toBeNull();
  });

  it("routes SOL to Solana", () => {
    expect(defaultRouteForSymbol(DESTINATIONS, "SOL")?.destinationChainId).toBe(SOLANA);
  });
});

describe("buyableSymbols / isBuyable", () => {
  it("collects offerable symbols by display ticker (cbBTC surfaces as BTC)", () => {
    expect(buyableSymbols(DESTINATIONS)).toEqual(new Set(["ETH", "USDT", "BTC", "WIF", "SOL"]));
  });

  it("reports buyability, resolving aliases and excluding undeliverable assets", () => {
    expect(isBuyable(DESTINATIONS, "eth")).toBe(true);
    expect(isBuyable(DESTINATIONS, "BTC")).toBe(true);
    expect(isBuyable(DESTINATIONS, "WIF")).toBe(true);
    expect(isBuyable(DESTINATIONS, "SOL")).toBe(true);
    expect(isBuyable(DESTINATIONS, "XRP")).toBe(false);
    expect(isBuyable(DESTINATIONS, "DOGE")).toBe(false);
  });
});

describe("displaySymbol", () => {
  it("shows a wrapped representation as the coin it represents", () => {
    expect(displaySymbol("cbBTC")).toBe("BTC");
    expect(displaySymbol("cbDOGE")).toBe("DOGE");
  });

  it("is case-insensitive on the input but returns the canonical display casing", () => {
    expect(displaySymbol("CBDOGE")).toBe("DOGE");
    expect(displaySymbol("cbdoge")).toBe("DOGE");
  });

  it("passes through any symbol with no alias unchanged", () => {
    expect(displaySymbol("USDC")).toBe("USDC");
    expect(displaySymbol("WETH")).toBe("WETH");
    expect(displaySymbol("RandomToken")).toBe("RandomToken");
  });
});

describe("displayNetwork", () => {
  it("shows Bitcoin for cbBTC regardless of its real settlement network", () => {
    expect(displayNetwork("cbBTC", "base-mainnet")).toBe("Bitcoin");
    expect(displayNetwork("BTC", "base-mainnet")).toBe("Bitcoin");
  });

  it("has no equivalent override for DOGE, which keeps its real network", () => {
    expect(displayNetwork("cbDOGE", "base-mainnet")).toBe("base-mainnet");
    expect(displayNetwork("DOGE", "base-mainnet")).toBe("base-mainnet");
  });

  it("passes through the real network unchanged for every other symbol", () => {
    expect(displayNetwork("USDC", "base-mainnet")).toBe("base-mainnet");
    expect(displayNetwork("ETH", "arb-mainnet")).toBe("arb-mainnet");
  });
});

describe("sortRoutes", () => {
  it("does not mutate its input", () => {
    const input = [
      route({ destinationChainId: POLYGON, chainName: "Polygon" }),
      route({ destinationChainId: BASE, chainName: "Base" }),
    ];
    const before = input.map((r) => r.chainName);
    sortRoutes(input);
    expect(input.map((r) => r.chainName)).toEqual(before);
  });
});

describe("holdingMatchesSymbol", () => {
  const cbBtcAddr = "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf";
  const dests = [
    ...DESTINATIONS,
    route({ symbol: "cbBTC", destinationChainId: BASE, chainName: "Base", asset: cbBtcAddr }),
  ];

  it("matches a held cbBTC against the BTC market through the alias", () => {
    const held = { network: "base-mainnet", address: cbBtcAddr, symbol: "cbBTC" };
    expect(holdingMatchesSymbol(held, dests, "BTC")).toBe(true);
  });

  it("matches by route address even when the wallet reports another symbol", () => {
    const held = { network: "base-mainnet", address: cbBtcAddr.toUpperCase(), symbol: "WRAPPED" };
    expect(holdingMatchesSymbol(held, dests, "BTC")).toBe(true);
  });

  it("matches native balances by plain symbol", () => {
    const held = { network: "base-mainnet", address: null, symbol: "ETH" };
    expect(holdingMatchesSymbol(held, dests, "ETH")).toBe(true);
  });

  it("rejects an unrelated token that shares nothing with the market", () => {
    const held = { network: "base-mainnet", address: "0xother", symbol: "PEPE" };
    expect(holdingMatchesSymbol(held, dests, "BTC")).toBe(false);
  });
});
