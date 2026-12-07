"use client";

import { useQuery } from "@tanstack/react-query";

export interface HyperliquidBookLevel {
  px: string;
  sz: string;
  n: number;
}

export interface HyperliquidOrderBook {
  coin: string;
  time: number;
  // Hyperliquid returns bids first and asks second.
  levels: [HyperliquidBookLevel[], HyperliquidBookLevel[]];
}

async function getOrderBook(symbol: string): Promise<HyperliquidOrderBook> {
  const response = await fetch(`/api/perp/orderbook?coin=${encodeURIComponent(symbol)}`, {
    cache: "no-store",
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object") {
    throw new Error("Order book unavailable");
  }
  return payload as HyperliquidOrderBook;
}

/** Keeps the terminal depth fresh without opening a second socket per panel. */
export function useHyperliquidOrderBook(symbol: string) {
  const query = useQuery({
    queryKey: ["hl-order-book", symbol],
    queryFn: () => getOrderBook(symbol),
    enabled: symbol.length > 0,
    staleTime: 1_000,
    refetchInterval: 1_500,
    refetchOnWindowFocus: true,
  });

  return {
    book: query.data ?? null,
    loading: query.isLoading,
    error: query.isError,
  };
}
