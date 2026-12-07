import { buyableLogos, destinationSymbols, type BuyRoute } from "@/lib/buy";
import { isSpotStable } from "@/lib/spot-chart";
import { swapRouteSymbols } from "@/lib/spot-swap";
import type { MarketToken } from "@/lib/market-catalog";

// The spot universe as one pure composition, shared by the browser's market
// hook and the dashboard feed on the server: every token Dextopus can deliver,
// minus stablecoins, enriched from the CoinGecko feed and the by-symbol price
// feed where available.

export interface SpotMarket {
  symbol: string;
  name: string;
  priceUsd: number;
  change24h: number;
  logo: string | null;
  // Real CoinGecko id when the asset is in the market feed, else null (no id
  // means we chart via TradingView or not at all).
  coingeckoId: string | null;
  marketCap: number;
  high24h?: number | null;
  low24h?: number | null;
  volume24h?: number | null;
}

// Markets taken off the spot desk on the maintainers' instruction
// (2026-09-07): RON (Ronin's native coin) and MON (Monad's). This is the BUY
// list only. A wallet that already holds any of them still sees the holding
// and sells it through the same route as before.
// Second batch (2026-09-07 16:29): GUN, xDAI (Gnosis native) and PLUME.
//
// DOGE was delisted with the first batch because it could be bought on spot
// but not sold there: the sell leg had no swap-route branch, so it asked
// Dextopus for a route to an asset Dextopus does not carry. useSpotSell now
// sells it through the same Base swap engine that buys it, so it is listed
// again.
export const SPOT_DELISTED: ReadonlySet<string> = new Set([
  "RON",
  "MON",
  "GUN",
  "XDAI",
  "PLUME",
  // 2026-09-07 later: DEGEN, on the maintainers' instruction.
  "DEGEN",
]);

// The Dextopus-buyable set, plus the small set of symbols that settle through
// a same-chain swap instead (see lib/spot-swap.ts): currently just DOGE, which
// Dextopus does not offer on any chain; minus the delisted markets.
export function spotSymbolsFor(destinations: BuyRoute[]): string[] {
  const catalog = destinationSymbols(destinations);
  return [...new Set([...catalog, ...swapRouteSymbols()])].filter(
    (s) => !isSpotStable(s) && !SPOT_DELISTED.has(s.toUpperCase())
  );
}

export function composeSpotMarkets(
  destinations: BuyRoute[],
  feed: MarketToken[],
  prices: Record<string, number>
): SpotMarket[] {
  const symbols = spotSymbolsFor(destinations);
  const logos = buyableLogos(destinations);
  const feedBySym = new Map<string, MarketToken>();
  for (const t of feed) feedBySym.set(t.symbol.toUpperCase(), t);

  const rows = symbols.map((sym) => {
    const f = feedBySym.get(sym.toUpperCase());
    return {
      symbol: sym,
      name: f?.name ?? sym,
      priceUsd: prices[sym] ?? f?.priceUsd ?? 0,
      change24h: f?.change24h ?? 0,
      logo: f?.logo ?? logos.get(sym) ?? null,
      coingeckoId: f?.id ?? null,
      marketCap: f?.marketCap ?? 0,
      high24h: f?.high24h ?? null,
      low24h: f?.low24h ?? null,
      volume24h: f?.volume24h ?? null,
    };
  });
  return rows.sort((a, b) => b.marketCap - a.marketCap || a.symbol.localeCompare(b.symbol));
}
