import "server-only";

import { cached } from "@/lib/server/response-cache";

// Prices for the native gas coins and for tokens addressed by contract, from
// DefiLlama's free current-price feed. This is the non-metered replacement for
// Alchemy's Prices API (symbols) and Portfolio API (token prices).
//
// The feed answers both ways:
//   - by CoinGecko id:  https://coins.llama.fi/prices/current/coingecko:ethereum
//   - by token:         https://coins.llama.fi/prices/current/base:0x8335...
// i.e. `${chain}:${address}` with dRPC/DefiLlama chain slugs.

const LLAMA_CURRENT = "https://coins.llama.fi/prices/current";
const TIMEOUT_MS = 8_000;
const MIN_CONFIDENCE = 0.8;
const TTL_MS = 60_000;
// One GET, ~40 ids: a price poll asks for a dozen symbols and a portfolio for
// the tokens it holds, so a chunk this size keeps both to one or two calls.
const IDS_PER_REQUEST = 40;

// Trading symbol -> CoinGecko id, for the coins the dashboard and the tracked
// native baseline ask for. Every native coin in NATIVE_TOKEN appears here, so
// a chain added there is never left unpriced (see NATIVE_PRICE_SYMBOLS).
const SYMBOL_COINGECKO_ID: Record<string, string> = {
  ETH: "ethereum",
  SOL: "solana",
  POL: "polygon-ecosystem-token",
  MATIC: "matic-network",
  APE: "apecoin",
  BERA: "berachain-bera",
  BNB: "binancecoin",
  CELO: "celo",
  HYPE: "hyperliquid",
  INK: "ink",
  MON: "monad",
  XDAI: "xdai",
  AVAX: "avalanche-2",
  RON: "ronin",
  BTC: "bitcoin",
  WBTC: "wrapped-bitcoin",
  CBBTC: "coinbase-wrapped-btc",
  USDC: "usd-coin",
  USDT: "tether",
  DAI: "dai",
  USDS: "usds",
  PYUSD: "paypal-usd",
};

// Alchemy-style network id (the app's) -> DefiLlama chain slug, used for the
// by-contract form. Solana slugs are "solana"; EVM chains use the same names
// the Data API does.
const LLAMA_CHAINS: Record<string, string> = {
  "eth-mainnet": "ethereum",
  "base-mainnet": "base",
  "arb-mainnet": "arbitrum",
  "opt-mainnet": "optimism",
  "polygon-mainnet": "polygon",
  "bnb-mainnet": "bsc",
  "avax-mainnet": "avax",
  "gnosis-mainnet": "gnosis",
  "linea-mainnet": "linea",
  "scroll-mainnet": "scroll",
  "zksync-mainnet": "zksync",
  "blast-mainnet": "blast",
  "zora-mainnet": "zora",
  "celo-mainnet": "celo",
  "soneium-mainnet": "soneium",
  "unichain-mainnet": "unichain",
  "worldchain-mainnet": "worldchain",
  "ink-mainnet": "ink",
  "apechain-mainnet": "apechain",
  "berachain-mainnet": "berachain",
  "hyperliquid-mainnet": "hyperliquid",
  "solana-mainnet": "solana",
};

interface LlamaCoin {
  price?: number;
  confidence?: number;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// One confidence-gated price per id. Never throws: an outage is "no price",
// which every caller treats as unpriced.
async function pricesFor(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  for (const page of chunk([...new Set(ids)], IDS_PER_REQUEST)) {
    try {
      const res = await fetch(`${LLAMA_CURRENT}/${encodeURIComponent(page.join(","))}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (!res.ok) continue;
      const body = (await res.json()) as { coins?: Record<string, LlamaCoin> };
      for (const [id, coin] of Object.entries(body.coins ?? {})) {
        const price = coin.price;
        // A thin or stale market is not a valuation: same rule as the
        // native and Solana feeds, so a spam token cannot invent a price.
        if (typeof price !== "number" || !(price > 0)) continue;
        if ((coin.confidence ?? 0) < MIN_CONFIDENCE) continue;
        out.set(id, price);
      }
    } catch {
      // Same: partial results are fine.
    }
  }
  return out;
}

function cachedPrices(ids: string[], load: () => Promise<Map<string, number>>) {
  return cached(`llama-prices:${ids.slice().sort().join(",")}`, load, TTL_MS);
}

/** USD price per trading symbol for the symbols DefiLlama knows. */
export async function fetchSymbolPrices(symbols: string[]): Promise<Map<string, number>> {
  const wanted = [...new Set(symbols.map((s) => s.toUpperCase()))].filter(
    (s) => s in SYMBOL_COINGECKO_ID
  );
  if (wanted.length === 0) return new Map();
  const ids = wanted.map((s) => `coingecko:${SYMBOL_COINGECKO_ID[s]}`);
  const byId = await cachedPrices(ids, () => pricesFor(ids));
  const out = new Map<string, number>();
  for (const symbol of wanted) {
    const price = byId.get(`coingecko:${SYMBOL_COINGECKO_ID[symbol]}`);
    if (price !== undefined) out.set(symbol, price);
  }
  return out;
}

/**
 * USD price per token contract (lowercased) on one network. A contract
 * DefiLlama does not price is absent rather than zero.
 */
export async function fetchContractPrices(
  network: string,
  addresses: string[]
): Promise<Map<string, number>> {
  const chain = LLAMA_CHAINS[network];
  if (!chain) return new Map();
  const ids = [...new Set(addresses.map((a) => a.toLowerCase()))].map((a) => `${chain}:${a}`);
  if (ids.length === 0) return new Map();
  const byId = await cachedPrices(ids, () => pricesFor(ids));
  const out = new Map<string, number>();
  for (const id of ids) {
    const price = byId.get(id);
    if (price !== undefined) out.set(id.slice(chain.length + 1), price);
  }
  return out;
}

/** True when DefiLlama is expected to price this network's native coin. */
export function llamaChain(network: string): string | null {
  return LLAMA_CHAINS[network] ?? null;
}

const LLAMA_CHART = "https://coins.llama.fi/chart";

interface LlamaChartPoint {
  timestamp?: number;
  price?: number;
}

/**
 * Hourly closes for one token over `hours`, ascending and de-duplicated (the
 * chart component rejects a repeated timestamp). This is the non-metered
 * replacement for Alchemy's historical-prices endpoint, which backs the RWA
 * chart and the 24h move. Never throws: a missing chart is a dash.
 */
export async function fetchContractHistory(
  network: string,
  address: string,
  hours: number
): Promise<{ time: number; value: number }[]> {
  const chain = LLAMA_CHAINS[network];
  if (!chain) return [];
  const id = `${chain}:${address.toLowerCase()}`;
  return cached(
    `llama-history:${id}:${hours}`,
    async () => {
      try {
        const res = await fetch(
          `${LLAMA_CHART}/${encodeURIComponent(id)}?span=${hours}&period=1h`,
          { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" }
        );
        if (!res.ok) return [];
        const body = (await res.json()) as {
          coins?: Record<string, { prices?: LlamaChartPoint[] }>;
        };
        const rows = body.coins?.[id]?.prices ?? [];
        const byTime = new Map<number, number>();
        for (const row of rows) {
          const time = row.timestamp;
          const value = row.price;
          if (typeof time !== "number" || typeof value !== "number") continue;
          if (!(value > 0)) continue;
          byTime.set(Math.floor(time), value);
        }
        return [...byTime.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([time, value]) => ({ time, value }));
      } catch {
        return [];
      }
    },
    TTL_MS
  );
}
