"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

export interface SpotNewsItem {
  title: string;
  url: string;
  source: string;
  publishedAt: string | null;
  sentiment: "Bullish" | "Bearish" | "Neutral";
  important: boolean;
}

export interface SpotNewsResponse {
  configured: boolean;
  provider?: string;
  items?: SpotNewsItem[];
  error?: string;
}

export function useSpotNews(symbol: string) {
  return useQuery<SpotNewsResponse>({
    queryKey: ["spot-news", symbol],
    enabled: Boolean(symbol),
    staleTime: 2 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    retry: false,
    queryFn: async () => {
      const response = await apiFetch(
        `/api/spot/news?symbol=${encodeURIComponent(symbol)}`,
        {},
        { anonymous: true }
      );
      const payload = (await response.json()) as SpotNewsResponse;
      if (!response.ok && response.status !== 503) {
        throw new Error(payload.error || "Could not load market news");
      }
      return payload;
    },
  });
}
