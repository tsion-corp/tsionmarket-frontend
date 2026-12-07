"use client";

import { useQuery } from "@tanstack/react-query";

export interface HyperliquidRecentTrade {
  coin: string;
  side: "A" | "B" | string;
  px: string;
  sz: string;
  time: number;
  tid?: number;
}

async function getRecentTrades(symbol: string): Promise<HyperliquidRecentTrade[]> {
  const response = await fetch(`/api/perp/trades?coin=${encodeURIComponent(symbol)}`, {
    cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(payload)) throw new Error("Recent trades unavailable");
  return payload as HyperliquidRecentTrade[];
}

export function useHyperliquidRecentTrades(symbol: string) {
  const query = useQuery({
    queryKey: ["hl-recent-trades", symbol],
    queryFn: () => getRecentTrades(symbol),
    enabled: symbol.length > 0,
    staleTime: 1_000,
    refetchInterval: 1_500,
    refetchOnWindowFocus: true,
  });

  return {
    trades: query.data ?? [],
    loading: query.isLoading,
    error: query.isError,
  };
}
