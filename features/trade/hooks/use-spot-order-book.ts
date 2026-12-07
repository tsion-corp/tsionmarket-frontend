"use client";

import { useEffect, useState } from "react";
import { spotChartSource } from "@/lib/spot-chart";
import { apiFetch } from "@/lib/api";

export interface SpotOrderBookLevel {
  price: number;
  quantity: number;
}

export interface SpotRecentTrade {
  price: number;
  quantity: number;
  time: number;
  buyerMaker: boolean;
}

export interface SpotMarketStats {
  high24h: number | null;
  low24h: number | null;
  volume24h: number | null;
}

const EMPTY: SpotOrderBookLevel[] = [];

/**
 * Reads Binance's public partial-depth stream for the liquid spot pairs that
 * already have a Binance TradingView market. Other long-tail assets stay
 * explicitly unavailable instead of showing invented depth.
 */
export function useSpotOrderBook(symbol: string) {
  const [bids, setBids] = useState<SpotOrderBookLevel[]>(EMPTY);
  const [asks, setAsks] = useState<SpotOrderBookLevel[]>(EMPTY);
  const [live, setLive] = useState(false);
  const [trades, setTrades] = useState<SpotRecentTrade[]>([]);
  const [stats, setStats] = useState<SpotMarketStats>({
    high24h: null,
    low24h: null,
    volume24h: null,
  });

  useEffect(() => {
    const source = spotChartSource(symbol);
    if (source.kind !== "tradingview") {
      return;
    }

    const pair = source.symbol.split(":")[1]?.toLowerCase();
    if (!pair) return;

    let cancelled = false;
    void apiFetch(`/api/spot/orderbook?symbol=${pair.toUpperCase()}`, {}, { anonymous: true })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (
          payload: {
            bids?: [string, string][];
            asks?: [string, string][];
            stats?: Partial<SpotMarketStats>;
          } | null
        ) => {
          if (!payload || cancelled) return;
          const parse = (levels: [string, string][] | undefined) =>
            (levels ?? [])
              .map(([price, quantity]) => ({ price: Number(price), quantity: Number(quantity) }))
              .filter((level) => Number.isFinite(level.price) && Number.isFinite(level.quantity));
          setBids(parse(payload.bids));
          setAsks(parse(payload.asks));
          setStats({
            high24h: payload.stats?.high24h ?? null,
            low24h: payload.stats?.low24h ?? null,
            volume24h: payload.stats?.volume24h ?? null,
          });
        }
      )
      .catch(() => undefined);

    // Binance's partial depth stream uses @depth20; @1000ms is not a valid
    // suffix for this stream and silently leaves the book empty.
    // Binance documents this as the market-data-only endpoint. It avoids the
    // exchange endpoint's regional/API gateway restrictions for public depth.
    const socket = new WebSocket(`wss://data-stream.binance.vision/ws/${pair}@depth20`);
    const tradeSocket = new WebSocket(`wss://data-stream.binance.vision/ws/${pair}@trade`);
    socket.onclose = () => setLive(false);
    socket.onerror = () => setLive(false);
    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          bids?: [string, string][];
          asks?: [string, string][];
        };
        const parse = (levels: [string, string][] | undefined) =>
          (levels ?? [])
            .map(([price, quantity]) => ({ price: Number(price), quantity: Number(quantity) }))
            .filter((level) => Number.isFinite(level.price) && Number.isFinite(level.quantity));
        const nextBids = parse(payload.bids);
        const nextAsks = parse(payload.asks);
        if (nextBids.length === 0 && nextAsks.length === 0) return;
        setBids(nextBids);
        setAsks(nextAsks);
        // Do not call the feed live merely because the socket opened. A live
        // indicator requires an actual depth frame from Binance.
        setLive(true);
      } catch {
        setLive(false);
      }
    };
    tradeSocket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as { p: string; q: string; T: number; m: boolean };
        const trade = {
          price: Number(payload.p),
          quantity: Number(payload.q),
          time: payload.T,
          buyerMaker: payload.m,
        };
        if (!Number.isFinite(trade.price) || !Number.isFinite(trade.quantity)) return;
        setTrades((current) => [trade, ...current].slice(0, 30));
      } catch {
        // Keep the last valid tape when a provider sends an unexpected frame.
      }
    };

    return () => {
      cancelled = true;
      socket.close();
      tradeSocket.close();
      setLive(false);
      setTrades([]);
      setStats({ high24h: null, low24h: null, volume24h: null });
    };
  }, [symbol]);

  const supported = spotChartSource(symbol).kind === "tradingview";
  return {
    bids: supported ? bids : EMPTY,
    asks: supported ? asks : EMPTY,
    live: supported && live,
    trades: supported ? trades : [],
    stats: supported ? stats : { high24h: null, low24h: null, volume24h: null },
  };
}
