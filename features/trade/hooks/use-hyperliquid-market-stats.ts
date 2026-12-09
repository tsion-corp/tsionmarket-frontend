"use client";

import { useQuery } from "@tanstack/react-query";
import { getCandles } from "@/features/trade/lib/hyperliquid-api";

export interface HyperliquidMarketStats {
  high24h: number | null;
  low24h: number | null;
}

async function readMarketStats(symbol: string): Promise<HyperliquidMarketStats> {
  const candles = await getCandles(symbol, Date.now() - 24 * 60 * 60 * 1000, "1h");
  const highs = candles.map((candle) => Number(candle.h)).filter(Number.isFinite);
  const lows = candles.map((candle) => Number(candle.l)).filter(Number.isFinite);
  return {
    high24h: highs.length > 0 ? Math.max(...highs) : null,
    low24h: lows.length > 0 ? Math.min(...lows) : null,
  };
}

export function useHyperliquidMarketStats(symbol: string) {
  const query = useQuery({
    queryKey: ["hl-market-stats", symbol],
    queryFn: () => readMarketStats(symbol),
    enabled: symbol.length > 0,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  return {
    stats: query.data ?? { high24h: null, low24h: null },
    loading: query.isLoading,
  };
}
