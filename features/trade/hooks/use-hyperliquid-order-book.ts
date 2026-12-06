"use client";

import { useQuery } from "@tanstack/react-query";
import { getOrderBook } from "@/features/trade/lib/hyperliquid-api";
import { normalizeOrderBook } from "@/features/trade/lib/order-book";

export function useHyperliquidOrderBook(symbol: string | null, enabled = true) {
  const query = useQuery({
    queryKey: ["hl-order-book", symbol],
    queryFn: async () => normalizeOrderBook(await getOrderBook(symbol as string)),
    enabled: enabled && symbol !== null,
    refetchInterval: 2_000,
  });
  return {
    book: query.data ?? null,
    loading: query.isLoading,
    error: query.isError,
  };
}
