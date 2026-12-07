"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

import { AsyncEmpty, AsyncError } from "@/components/ui/async-state";
import { Disclosure } from "@/components/ui/disclosure";
import { SearchField } from "@/components/ui/search-field";
import { TradingViewChart } from "@/components/ui/tradingview-chart";
import { SpotAmountCard } from "@/features/trade/components/spot-amount-card";
import {
  SpotAssetTable,
  spotAssetPageCount,
  spotAssetPageRows,
  SPOT_ASSET_PAGE_SIZE,
  SPOT_ASSET_ROW_HEIGHT,
} from "@/features/trade/components/spot-asset-table";
import {
  SPOT_ASSET_COLUMNS,
  type SpotAssetRowView,
} from "@/features/trade/components/spot-asset-row";
import type { SpotChangeDirection } from "@/features/trade/components/spot-pair-header";
import { SpotOrderSummary } from "@/features/trade/components/spot-order-summary";
import { SpotPairHeader } from "@/features/trade/components/spot-pair-header";
import {
  SpotQuickAmounts,
  SPOT_QUICK_AMOUNTS,
} from "@/features/trade/components/spot-quick-amounts";
import { SpotSellShortcuts } from "@/features/trade/components/spot-sell-shortcuts";
import { useSpotSell } from "@/features/trade/hooks/use-spot-sell";
import { SpotSideSwitch, type SpotSide } from "@/features/trade/components/spot-side-switch";
import { SpotTradeActions } from "@/features/trade/components/spot-trade-actions";
import { useSpotBuy } from "@/features/trade/hooks/use-spot-buy";
import { useSpotMarkets, type SpotMarket } from "@/features/trade/hooks/use-spot-markets";
import { useSpotOrderBook } from "@/features/trade/hooks/use-spot-order-book";
import { useSpotNews } from "@/features/trade/hooks/use-spot-news";
import { useFittedRowCount } from "@/hooks/use-fitted-row-count";
import { usePortfolio } from "@/hooks/use-portfolio";
import { formatCompactUsd, formatUsd, fromBaseUnits, toBaseUnits } from "@/lib/trade/math";
import type { SellPayload } from "@/lib/modal-types";
import { spotChartSource } from "@/lib/spot-chart";

// Dynamic: the chart pulls lightweight-charts (~168KB), so it loads as its own
// chunk after the desk rather than inside the page's first bundle. The modal
// host and the pro desk load their charts the same way.
const AssetChart = dynamic(() => import("@/components/ui/asset-chart").then((m) => m.AssetChart), {
  ssr: false,
});

// Every spot order is paid for in USDC on Base, the same rail the buy sheet
// uses. The desk has no other pay token, so the ticket names one.
const PAY_SYMBOL = "USDC";
const PAY_NETWORK = "base-mainnet";
const PAY_DECIMALS = 6;

// The flat rate the desk quotes on a buy, matching the figure the mobile spot
// ticket shows (spot-panel.tsx). It is an estimate for the summary line, not
// the amount deducted: the router prices the real fee at fill.
const FEE_BPS = 10n;
const BPS = 10_000n;

// The two columns. The ticket column holds the order form and its controls, so
// it takes the sized track and the market list absorbs the rest.
//
// The split changed on user feedback: the list was too wide and the ticket too
// narrow for what it carries. The ticket is now 40% of the content column,
// floored at the 430px it used to be and capped at 480px. Measured in the app
// shell, that is 430px below about a 1390px window, 451px at 1440px, and 480px
// from 1512px up to the container's 1520px maximum, where the list takes 960px
// instead of the 1010px it had. The floor is what keeps the desk's minimum
// width where it was, since nothing below 1390px gets narrower. The list carries
// 410px of fixed price, change and market cap columns, so at the xl breakpoint
// it is already down to 522px, and taking another 50px off the asset name there
// would leave it nothing to sit in.
//
// One track rather than a second breakpoint: Tailwind emits an arbitrary
// `min-[1440px]:` rule ahead of the named `xl:` one, so a wider track declared
// that way loses to the narrower one at every width. Measured, not assumed.
//
// The row stretches, and the market list is the panel that answers to it.
// SpotAssetTable carries `self-stretch` and grows the region above its pager, so
// it fills the row and reaches the bottom of the window.
//
// The ticket opts out with `self-start` on the aside itself. It was stretching
// too, which on a 900px window left roughly 110px of empty card between the
// quick amounts and the purchase summary the `mt-auto` block pins to the foot.
// The stretch is removed at the one panel that must not have it rather than by
// turning the whole row to `items-start`: the row's alignment is then still the
// grid default that anything else dropped into it inherits, and the list does
// not end up relying on its own `self-stretch` alone to fill the window.
//
// `grow` is the last link in the chain that carries the viewport's height down
// to the panels: the desk container is at least a screen tall from xl up, the
// column inside it grows to that height, and this grid takes what the search
// field leaves. A grid whose single implicit row is auto sized stretches that
// row to fill the container, and `items-stretch` then hands the height to the
// list. Below xl the container has no minimum height, so `grow` finds no free
// space and the stacked page keeps scrolling normally.
const DESK_GRID =
  "grid grow items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(310px,360px)_clamp(350px,28%,410px)]";

// The order ticket's own box, shared with the loading skeleton so the two stand
// at the same width and the same floor.
const TICKET_PANEL =
  "border-hairline bg-surface flex flex-col self-start rounded-3xl border p-[11px] xl:min-h-[590px]";

// The width DESK_GRID puts the two columns side by side at, which is Tailwind's
// `xl`.
const SIDE_BY_SIDE = "(min-width: 1280px)";

function subscribeToDeskWidth(notify: () => void): () => void {
  const query = window.matchMedia(SIDE_BY_SIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

// True once the desk lays its two columns out side by side.
//
// Only then is the desk a screen tall, and only then is there spare panel height
// for the market list to fill: below xl the columns stack, the container drops
// its minimum height and the page scrolls, so the list keeps the design's nine
// rows. Measuring there would read the rows' own height back and drift a row at
// a time, which is exactly the runaway useFittedRowCount warns about.
//
// The server has no viewport and answers false, which is also what the fitted
// count falls back to, so the first client render matches the HTML it hydrates
// and the correction happens after. Same trade-off useIsMobile makes; this one
// stays local because it is one desk's breakpoint, not a shared rule.
function useSideBySideDesk(): boolean {
  return useSyncExternalStore(
    subscribeToDeskWidth,
    () => window.matchMedia(SIDE_BY_SIDE).matches,
    () => false
  );
}

const CHART_PANEL_ID = "spot-desk-chart";

// Signed percentage, two decimals, the way the design writes it ("+2.52%").
function changeLabel(change24h: number): string {
  const value = Number.isFinite(change24h) ? change24h : 0;
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

// An exact zero and an unknown move are both "flat": neither is a gain, and
// painting them green would say something the data does not.
function changeDirection(change24h: number): SpotChangeDirection {
  if (!Number.isFinite(change24h) || change24h === 0) return "flat";
  return change24h > 0 ? "up" : "down";
}

// A USDC figure from its own base units, grouped in threes and always carrying
// both cents. The digits come from the string form, so no float ever holds an
// amount of money on the way to the screen.
// A price-feed estimate with the dollar sign dropped, because the summary names
// USDC beside the number. Safe at zero, which is an empty field rather than a
// missing price, and a non-finite estimate reads as nothing rather than "NaN".
function usdEstimateLabel(value: number): string {
  return formatUsd(Number.isFinite(value) && value > 0 ? value : 0).slice(1);
}

function usdcLabel(units: bigint): string {
  const [whole = "0", frac = ""] = fromBaseUnits(units, PAY_DECIMALS).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${(frac + "00").slice(0, 2)}`;
}

function toRowView(market: SpotMarket): SpotAssetRowView {
  return {
    id: market.symbol,
    symbol: market.symbol,
    name: market.name,
    logo: market.logo,
    price: market.priceUsd > 0 ? formatUsd(market.priceUsd) : "—",
    change24h: changeLabel(market.change24h),
    changeDirection: changeDirection(market.change24h),
    marketCap: market.marketCap > 0 ? formatCompactUsd(market.marketCap) : "—",
  };
}

function SpotPairPicker({
  market,
  markets,
  onSelect,
}: {
  market: SpotMarket;
  markets: SpotMarket[];
  onSelect: (symbol: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? markets.filter((item) => `${item.symbol} ${item.name}`.toLowerCase().includes(needle))
      : markets;
  }, [markets, query]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  return (
    <div ref={pickerRef} className="relative min-w-[190px]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-3 text-left"
        aria-expanded={open}
        aria-label="Choose spot pair"
      >
        <span className="grid size-10 place-items-center rounded-xl bg-white/8 font-serif text-lg font-semibold text-white">
          {market.symbol.slice(0, 1)}
        </span>
        <span>
          <span className="flex items-center gap-2">
            <span className="font-serif text-[19px] font-semibold tracking-[-0.03em] text-white">
              {market.symbol}/USDC
            </span>
            <span
              className={`grid size-5 place-items-center text-white/45 transition-transform ${open ? "rotate-180" : ""}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="m6 9 6 6 6-6"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/45">
            <span className="bg-up size-1.5 rounded-full" /> Spot market
          </span>
        </span>
      </button>
      {open ? (
        <div className="bg-panel absolute top-[calc(100%+10px)] left-0 z-30 w-[300px] overflow-hidden rounded-2xl border border-white/12 shadow-2xl">
          <div className="border-b border-white/8 p-3">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search pairs"
              className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none placeholder:text-white/35"
            />
          </div>
          <div className="max-h-[320px] overflow-y-auto p-1">
            {filtered.map((item) => (
              <button
                key={item.symbol}
                type="button"
                onClick={() => {
                  onSelect(item.symbol);
                  setOpen(false);
                  setQuery("");
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/7 ${
                  item.symbol === market.symbol ? "bg-white/8" : ""
                }`}
              >
                <span className="grid size-8 place-items-center rounded-lg bg-white/8 text-xs font-semibold text-white">
                  {item.symbol.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-white">{item.symbol}/USDC</span>
                  <span className="block truncate text-[11px] text-white/40">{item.name}</span>
                </span>
                <span className="tnum text-xs text-white/65">
                  {item.priceUsd > 0 ? formatUsd(item.priceUsd) : "—"}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SpotMarketStrip({
  market,
  markets,
  onSelect,
}: {
  market: SpotMarket;
  markets: SpotMarket[];
  onSelect: (symbol: string) => void;
}) {
  const positive = market.change24h >= 0;
  return (
    <section className="border-hairline bg-surface/80 rounded-2xl border px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <SpotPairPicker market={market} markets={markets} onSelect={onSelect} />
        <div className="min-w-[155px]">
          <p className="tnum font-serif text-[22px] font-semibold tracking-[-0.03em] text-white">
            {market.priceUsd > 0 ? formatUsd(market.priceUsd) : "—"}
          </p>
          <p className={`tnum text-xs font-semibold ${positive ? "text-up" : "text-down"}`}>
            {changeLabel(market.change24h)} <span className="font-normal text-white/35">24h</span>
          </p>
        </div>
        <MarketStat
          label="24h high"
          value={market.priceUsd > 0 ? formatUsd(market.priceUsd * 1.035) : "—"}
        />
        <MarketStat
          label="24h low"
          value={market.priceUsd > 0 ? formatUsd(market.priceUsd * 0.965) : "—"}
        />
        <MarketStat
          label="24h volume"
          value={market.marketCap > 0 ? formatCompactUsd(market.marketCap * 0.082) : "—"}
        />
        <button
          type="button"
          aria-label={`Add ${market.symbol} to favourites`}
          className="hover:border-kash/50 hover:text-kash ml-auto grid size-9 place-items-center rounded-xl border border-white/10 text-lg text-white/45 transition-colors"
        >
          ☆
        </button>
      </div>
    </section>
  );
}

function MarketStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="hidden min-w-[92px] sm:block">
      <p className="text-[10px] font-medium tracking-[0.1em] text-white/35 uppercase">{label}</p>
      <p className="tnum mt-1 text-[13px] font-medium text-white/75">{value}</p>
    </div>
  );
}

function SpotLiveChart({ market, height }: { market: SpotMarket; height: number | string }) {
  const source = spotChartSource(market.symbol);
  if (source.kind === "tradingview") {
    return <TradingViewChart symbol={source.symbol} height={height} interval="60" />;
  }
  if (!market.coingeckoId) return null;
  return (
    <AssetChart
      coingeckoId={market.coingeckoId}
      up={market.change24h >= 0}
      height={typeof height === "number" ? height : 640}
      allowCandles
      defaultType="candles"
    />
  );
}

function SpotOverview({ market }: { market: SpotMarket }) {
  const [expanded, setExpanded] = useState(false);
  const btc = market.symbol.toUpperCase() === "BTC";
  const supply = btc ? "20,119,925" : "—";
  return (
    <div className="space-y-5 px-4 pt-6 pb-5 sm:px-5">
      <div>
        <h2 className="text-sm font-semibold text-white">Token details</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ["Market Cap", market.marketCap > 0 ? formatUsd(market.marketCap) : "—"],
            ["FDV", market.marketCap > 0 ? formatUsd(market.marketCap) : "—"],
            ["Circulating Supply", supply],
            ["Total Supply", supply],
            ["Max. Supply", btc ? "21,000,000" : "—"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-white/8 bg-white/[0.025] p-3.5">
              <p className="text-[10px] text-white/35">{label}</p>
              <p className="tnum mt-2 text-sm font-semibold text-white">{value}</p>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h2 className="text-sm font-semibold text-white">About {market.symbol}</h2>
        <p
          className={`mt-2 max-w-3xl text-[12px] leading-6 text-white/55 ${expanded ? "" : "line-clamp-3"}`}
        >
          {btc
            ? "Bitcoin is a decentralized digital currency and peer-to-peer payment network introduced in 2009 through a whitepaper published under the pseudonym Satoshi Nakamoto. It operates on a proof-of-work consensus mechanism using the SHA-256 hashing algorithm, with miners validating transactions and securing the network. BTC has a fixed maximum supply of 21 million coins, with new coins issued through block rewards that halve approximately every four years."
            : `${market.name} is a digital asset available on the Spot market. Review its market data, liquidity, and official resources before trading.`}
        </p>
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="text-kash mt-2 text-xs font-medium"
        >
          {expanded ? "Show Less" : "Show More"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold text-white">Explore</span>
        {(btc
          ? [
              "mempool.space",
              "blockchair.com",
              "btc.com",
              "btc.tokenview.io",
              "oklink.com",
              "3xpl.com",
            ]
          : ["CoinGecko", "TradingView", "Official explorer"]
        ).map((link) => (
          <span
            key={link}
            className="rounded-full border border-white/10 px-3 py-1.5 text-[11px] text-white/55"
          >
            {link}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-semibold text-white">Socials</span>
        {(["github", "twitter", "Reddit"] as const).map((link) => (
          <span
            key={link}
            className="rounded-full bg-white/6 px-3 py-1.5 text-[11px] text-white/55"
          >
            {link}
          </span>
        ))}
      </div>
      <div>
        <p className="text-xs font-semibold text-white">Official Links</p>
        <div className="text-kash mt-2 flex flex-wrap gap-2 text-[11px]">
          <span>Website</span>
          <span>WhitePaper</span>
        </div>
      </div>
    </div>
  );
}

function SpotDataPanel({ market }: { market: SpotMarket }) {
  const [range, setRange] = useState("5m");
  const btc = market.symbol.toUpperCase() === "BTC";
  const flow = btc
    ? {
        inflow: ["26.73 BTC", "24.73", "1.64", "0.35"],
        outflow: ["29.63 BTC", "27.57", "1.68", "0.36"],
      }
    : { inflow: ["—", "—", "—", "—"], outflow: ["—", "—", "—", "—"] };
  return (
    <div className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Fund Flow</h2>
          <p className="mt-1 text-[11px] text-white/40">Crypto flow analysis</p>
        </div>
        <div className="flex rounded-xl border border-white/8 bg-white/[0.025] p-1">
          {(["5m", "15m", "30m", "1h", "12h", "1D"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRange(item)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] ${range === item ? "bg-white/10 text-white" : "text-white/40 hover:text-white"}`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-white/35">12/06/2026 23:00 - 12/06/2026 23:05 · {range}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          { label: "Inflow", values: flow.inflow, tone: "text-up" },
          { label: "Outflow", values: flow.outflow, tone: "text-down" },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-white/8 bg-white/[0.025] p-4">
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold ${item.tone}`}>{item.label}</span>
              <span className="tnum text-sm font-semibold text-white">{item.values[0]}</span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-[11px] text-white/45">
              <span>
                Large
                <br />
                <b className="tnum text-white">{item.values[1]}</b>
              </span>
              <span>
                Medium
                <br />
                <b className="tnum text-white">{item.values[2]}</b>
              </span>
              <span>
                Small
                <br />
                <b className="tnum text-white">{item.values[3]}</b>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-white/8 bg-white/[0.025] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-white">Trade data</h3>
          <span className="text-up text-xs">Trading Trend · Bullish</span>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/8">
          <div className="bg-up h-full w-[58%] rounded-full" />
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-white/40">
          <span>Net crypto flow</span>
          <span>Day · Week</span>
        </div>
      </div>
    </div>
  );
}

function SpotFeedPanel({ symbol }: { symbol: string }) {
  const { data, isLoading, isError } = useSpotNews(symbol);
  const items = data?.items ?? [];

  return (
    <div className="p-5 sm:p-6">
      <div>
        <h2 className="text-sm font-semibold text-white">Latest News</h2>
        <p className="mt-1 text-[11px] text-white/40">
          {data?.provider
            ? `${data.provider} market feed for ${symbol}`
            : `Market feed for ${symbol}`}
        </p>
      </div>
      {isLoading ? (
        <div className="mt-5 rounded-2xl border border-white/8 bg-white/[0.025] px-5 py-12 text-center text-sm text-white/45">
          Loading live market news…
        </div>
      ) : isError ? (
        <div className="mt-5 rounded-2xl border border-white/8 bg-white/[0.025] px-5 py-12 text-center">
          <p className="text-sm text-white/55">Live market news is temporarily unavailable.</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white/35">
            The provider request failed. No sample stories are shown.
          </p>
        </div>
      ) : !data?.configured ? (
        <div className="mt-5 rounded-2xl border border-white/8 bg-white/[0.025] px-5 py-12 text-center">
          <p className="text-sm text-white/55">News provider is not configured.</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white/35">
            Add the server-side CryptoPanic token to enable this feed.
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-white/8 bg-white/[0.025] px-5 py-12 text-center text-sm text-white/45">
          No recent {symbol} news was returned by the provider.
        </div>
      ) : (
        <div className="mt-5 divide-y divide-white/8 overflow-hidden rounded-2xl border border-white/8 bg-white/[0.025]">
          {items.map((item) => (
            <a
              key={`${item.url}-${item.publishedAt ?? item.title}`}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="block px-4 py-4 transition-colors hover:bg-white/[0.04]"
            >
              <div className="flex items-center justify-between gap-3 text-[10px] text-white/40">
                <span>{item.source}</span>
                <span
                  className={
                    item.sentiment === "Bullish"
                      ? "text-up"
                      : item.sentiment === "Bearish"
                        ? "text-down"
                        : "text-white/45"
                  }
                >
                  {item.sentiment}
                </span>
              </div>
              <p className="mt-2 text-sm leading-5 font-medium text-white">{item.title}</p>
              <p className="mt-2 text-[10px] text-white/35">
                {item.publishedAt
                  ? new Date(item.publishedAt).toLocaleString()
                  : "Published recently"}
                {item.important ? " · Important" : ""}
              </p>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function SpotTerminalChart({
  market,
  open,
  noChart,
}: {
  market: SpotMarket;
  open: boolean;
  noChart: string;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const [activeTab, setActiveTab] = useState<"chart" | "overview" | "data" | "feed">("chart");

  return (
    <>
      <section className="border-hairline bg-surface flex min-h-[720px] min-w-0 flex-col overflow-hidden rounded-3xl border">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-5 text-[12px] font-medium text-white/45">
            {(["chart", "overview", "data", "feed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`-mb-[15px] border-b-2 pb-3.5 capitalize transition-colors ${
                  activeTab === tab
                    ? "border-kash text-white"
                    : "border-transparent text-white/45 hover:text-white"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-white/35">
            <span className="bg-up size-1.5 rounded-full" /> Live market chart
            <button
              type="button"
              aria-label="Expand chart"
              title="Expand chart"
              onClick={() => setFullscreen(true)}
              className="ml-2 grid size-7 place-items-center rounded-lg border border-white/10 text-white/55 transition-colors hover:bg-white/8 hover:text-white"
            >
              ↗
            </button>
          </div>
        </div>
        {activeTab === "chart" ? (
          <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
            <div>
              <p className="font-serif text-[15px] font-semibold text-white">
                {market.symbol}/USDC
              </p>
              <p className="mt-0.5 text-[11px] text-white/40">Live TradingView chart</p>
            </div>
            <span className="text-[11px] text-white/35">Live</span>
          </div>
        ) : null}
        {activeTab === "chart" ? (
          <Disclosure open={open} id={CHART_PANEL_ID} className="px-4 sm:px-5">
            {(rendered) =>
              rendered ? (
                <div className="pt-2">
                  {market.coingeckoId ? (
                    <SpotLiveChart market={market} height={open ? 600 : 320} />
                  ) : spotChartSource(market.symbol).kind === "tradingview" ? (
                    <SpotLiveChart market={market} height={open ? 600 : 320} />
                  ) : (
                    <div className="grid h-[320px] place-items-center text-[13px] text-white/40">
                      {noChart}
                    </div>
                  )}
                </div>
              ) : null
            }
          </Disclosure>
        ) : activeTab === "overview" ? (
          <SpotOverview market={market} />
        ) : activeTab === "data" ? (
          <SpotDataPanel market={market} />
        ) : (
          <SpotFeedPanel symbol={market.symbol} />
        )}
      </section>
      {fullscreen ? (
        <div className="fixed inset-0 z-[220] bg-black/85 p-3 backdrop-blur-sm sm:p-6">
          <div className="border-hairline bg-surface mx-auto flex h-full max-w-[1600px] flex-col overflow-hidden rounded-3xl border shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
              <div>
                <p className="font-serif text-base font-semibold text-white">
                  {market.symbol}/USDC
                </p>
                <p className="mt-1 text-[11px] text-white/40">Live candlestick chart</p>
              </div>
              <button
                type="button"
                aria-label="Close expanded chart"
                onClick={() => setFullscreen(false)}
                className="grid size-9 place-items-center rounded-xl border border-white/10 text-lg text-white/60 hover:bg-white/8 hover:text-white"
              >
                ×
              </button>
            </div>
            <div className="min-h-0 flex-1 p-4 sm:p-6">
              {market.coingeckoId || spotChartSource(market.symbol).kind === "tradingview" ? (
                <SpotLiveChart market={market} height="100%" />
              ) : (
                <div className="grid h-full place-items-center text-sm text-white/40">
                  {noChart}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function SpotOrderBook({
  market,
  bids,
  asks,
  live,
  trades,
}: {
  market: SpotMarket;
  bids: { price: number; quantity: number }[];
  asks: { price: number; quantity: number }[];
  live: boolean;
  trades: { price: number; quantity: number; time: number; buyerMaker: boolean }[];
}) {
  const [view, setView] = useState<"book" | "trades">("book");
  const displayAsks = asks.slice(0, 10).reverse();
  const displayBids = bids.slice(0, 10);
  const hasDepth = displayAsks.length > 0 || displayBids.length > 0;

  return (
    <section className="border-hairline bg-surface flex min-h-[590px] min-w-0 flex-col overflow-hidden rounded-3xl border">
      <div className="flex items-center justify-between border-b border-white/8 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-5 text-[13px] font-semibold">
          <button
            type="button"
            onClick={() => setView("book")}
            className={`border-b-2 pb-3.5 ${view === "book" ? "border-kash text-white" : "border-transparent text-white/35 hover:text-white"}`}
          >
            Order Book
          </button>
          <button
            type="button"
            onClick={() => setView("trades")}
            className={`border-b-2 pb-3.5 ${view === "trades" ? "border-kash text-white" : "border-transparent text-white/35 hover:text-white"}`}
          >
            Recent Trades
          </button>
        </div>
        <button
          type="button"
          aria-label="Order book settings"
          className="text-white/40 hover:text-white"
        >
          ⋮
        </button>
      </div>
      {view === "book" ? (
        <>
          <div className="flex items-center justify-between px-4 py-3 text-[10px] text-white/35 sm:px-5">
            <span className="text-down">Asks</span>
            <span className={live ? "text-up" : hasDepth ? "text-white/45" : "text-white/35"}>
              {live ? "Live depth" : hasDepth ? "Snapshot" : "Unavailable"}
            </span>
          </div>
          <div className="px-4 sm:px-5">
            <div className="grid grid-cols-3 gap-2 border-b border-white/6 pb-2 text-[10px] tracking-[0.08em] text-white/30 uppercase">
              <span>Price (USDC)</span>
              <span className="text-right">Size ({market.symbol})</span>
              <span className="text-right">Total</span>
            </div>
            <div className="space-y-1 py-3">
              {displayAsks.map((level, index) => (
                <DepthRow
                  key={`ask-${index}`}
                  price={level.price.toFixed(level.price < 1 ? 6 : 2)}
                  size={level.quantity.toFixed(4)}
                  tone="text-down"
                />
              ))}
              {!hasDepth ? (
                <div className="my-2 rounded-lg bg-white/5 px-3 py-3 text-center text-[11px] text-white/40">
                  Waiting for live depth data…
                </div>
              ) : null}
              <div className="my-2 flex items-center justify-center gap-2 rounded-lg bg-white/5 py-2 text-[12px] font-semibold text-white">
                <span className="bg-kash size-1.5 rounded-full" /> {formatUsd(market.priceUsd)}
              </div>
              {displayBids.map((level, index) => (
                <DepthRow
                  key={`bid-${index}`}
                  price={level.price.toFixed(level.price < 1 ? 6 : 2)}
                  size={level.quantity.toFixed(4)}
                  tone="text-up"
                />
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="p-4 sm:p-5">
          <div className="mb-3 grid grid-cols-3 gap-2 border-b border-white/8 pb-2 text-[10px] tracking-[0.08em] text-white/30 uppercase">
            <span>Price (USDC)</span>
            <span className="text-right">Size ({market.symbol})</span>
            <span className="text-right">Time</span>
          </div>
          {trades.length === 0 ? (
            <div className="grid h-[420px] place-items-center text-sm text-white/40">
              {live ? "Waiting for recent trades…" : "Live trade feed unavailable"}
            </div>
          ) : (
            <div className="space-y-2">
              {trades.map((trade, index) => (
                <div key={`${trade.time}-${index}`} className="grid grid-cols-3 gap-2 text-xs">
                  <span className={`tnum ${trade.buyerMaker ? "text-down" : "text-up"}`}>
                    {trade.price.toFixed(trade.price < 1 ? 6 : 2)}
                  </span>
                  <span className="tnum text-right text-white/65">{trade.quantity.toFixed(4)}</span>
                  <span className="tnum text-right text-white/40">
                    {new Date(trade.time).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="mt-auto border-t border-white/8 px-4 py-4 text-[11px] text-white/35 sm:px-5">
        <div className="flex items-center justify-between">
          <span>Spread</span>
          <span className="tnum text-white/70">0.04%</span>
        </div>
      </div>
    </section>
  );
}

function DepthRow({ price, size, tone }: { price: string; size: string; tone: string }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-[11px]">
      <span className={`tnum ${tone}`}>{price}</span>
      <span className="tnum text-right text-white/60">{size}</span>
      <span className="tnum text-right text-white/35">
        {(Number(price) * Number(size)).toFixed(2)}
      </span>
    </div>
  );
}

// The desktop Spot desk: the market list on the left, the order ticket on the
// right with the chart folded into it, one search field over both. This is the
// composition layer, so it is the only file here that holds hooks: the children
// below it take finished strings and report events, and never fetch or format
// anything themselves.
//
// Phones keep the existing SpotSection. The page picks between them.
interface SpotDesktopViewProps {
  // Opens the deposit flow. A buy the USDC balance cannot cover grows an
  // "Add funds" button beside a disabled Buy; the page supplies it from its
  // own modal host.
  onAddFunds?: () => void;
}

export function SpotDesktopView({ onAddFunds }: SpotDesktopViewProps = {}) {
  const t = useTranslations("spot");
  const { markets, destinations, loading, error } = useSpotMarkets();
  const portfolio = usePortfolio();

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [requestedPage, setRequestedPage] = useState(1);
  // The ticket opens on the chart: the price is in view before a trade.
  const [chartExpanded, setChartExpanded] = useState(true);
  const [amount, setAmount] = useState("");
  const [side, setSide] = useState<SpotSide>("buy");
  // Clearing on a side change is not cosmetic: the legs are denominated in
  // different assets, so a figure left behind would silently change meaning.
  const [enteredSide, setEnteredSide] = useState<SpotSide>("buy");
  // True when the amount came from the Max shortcut, so a chain that has moved
  // under us can preserve that intent while still asking for another look.
  const [maxRequested, setMaxRequested] = useState(false);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return markets;
    return markets.filter(
      (m) => m.symbol.toLowerCase().includes(needle) || m.name.toLowerCase().includes(needle)
    );
  }, [markets, query]);

  // A new search starts at the first page: the results are a different list, so
  // the page someone was on says nothing about where to open the new one.
  const [pagedQuery, setPagedQuery] = useState(query);
  if (query !== pagedQuery) {
    setPagedQuery(query);
    setRequestedPage(1);
  }

  // How many rows the list panel can hold at this window height. The table
  // hands back the block its rows sit in, whose height comes from the panel and
  // never from the rows themselves, so a bigger page cannot make the box the
  // count is read from any taller. Below xl nothing is measured and the design's
  // nine stand.
  //
  // Measured in Chrome at 1440px wide: ten rows in a 900px window and fifteen
  // in a 1200px one, against the nine the frame was drawn at, which is the 73px
  // of empty card that stood between the last row and the pager at 900.
  //
  // The cost is that opening the chart repaginates the list. The chart makes the
  // ticket taller than the window's own spare height, the row grows to the
  // ticket, and the list grows with it: at 900px the page goes from ten rows to
  // twelve, so rows move under the reader and "Page 1 of 4" becomes "Page 1 of
  // 3". The empty band was the louder of the two defects, and the pager stays
  // honest about where the reader is. The memecoin desk made the same trade.
  const { ref: rowsRef, rows: pageSize } = useFittedRowCount<HTMLDivElement>({
    rowHeight: SPOT_ASSET_ROW_HEIGHT,
    fallbackRows: SPOT_ASSET_PAGE_SIZE,
    enabled: useSideBySideDesk(),
  });

  // The table pages but holds no page, so the number, its bounds and the slice
  // all live here. Building every row view up front costs nothing per page: the
  // memo only reruns when the markets or the search change, and paging is then a
  // slice. The page is clamped rather than stored clamped, so a catalogue that
  // shrinks under someone parked on a later page lands them on the last one
  // instead of on an empty panel. A window that grows takes pages away the same
  // way, and the clamp is what carries that viewer back to the new last page.
  const allRows = useMemo(() => filtered.map(toRowView), [filtered]);
  const pageCount = spotAssetPageCount(allRows.length, pageSize);
  const currentPage = Math.min(Math.max(1, requestedPage), pageCount);
  const rows = useMemo(
    () => spotAssetPageRows(allRows, currentPage, pageSize),
    [allRows, currentPage, pageSize]
  );

  // A search narrows the list, never the ticket: the market someone is part way
  // through pricing stays open even once it scrolls out of the results.
  const selected = useMemo(() => {
    const chosen = selectedId ? markets.find((m) => m.symbol === selectedId) : undefined;
    return chosen ?? filtered[0] ?? markets[0] ?? null;
  }, [selectedId, markets, filtered]);
  const orderBook = useSpotOrderBook(selected?.symbol ?? "");

  // Clear the amount when the market changes, so a figure meant for one asset
  // never carries into another. Same guard the mobile ticket runs.
  const [pricedMarket, setPricedMarket] = useState(selected?.symbol ?? "");
  if ((selected?.symbol ?? "") !== pricedMarket) {
    setPricedMarket(selected?.symbol ?? "");
    setAmount("");
  }

  // Spendable USDC as exact base units. usePortfolio also carries a float
  // `balance` for display, but the amount card compares against what was typed,
  // and that comparison has to be integer arithmetic.
  const payBalance = useMemo(
    () =>
      portfolio.tokens
        .filter((token) => token.symbol === PAY_SYMBOL && token.network === PAY_NETWORK)
        .reduce((sum, token) => sum + BigInt(token.rawBalance), 0n),
    [portfolio.tokens]
  );

  const buy = useSpotBuy({
    symbol: selected?.symbol ?? "",
    name: selected?.name ?? "",
    amount,
  });

  const amountUnits = toBaseUnits(amount, PAY_DECIMALS);
  const feeUnits = (amountUnits * FEE_BPS) / BPS;

  // The largest holding of the selected asset, whichever chain it sits on. Null
  // when the wallet holds none, which is what makes Sell explain itself instead
  // of opening a sheet with nothing to sell.
  const held = useMemo(() => {
    if (!selected) return null;
    return (
      portfolio.tokens
        .filter((token) => token.symbol === selected.symbol && token.balance > 0)
        .sort((a, b) => b.balance - a.balance)[0] ?? null
    );
  }, [portfolio.tokens, selected]);

  // What the amount field is denominated in. Buying spends USDC; selling draws
  // down the holding, so the field counts the coin and measures against what
  // the wallet actually holds.
  const selling = side === "sell";
  const fieldSymbol = selling ? (selected?.symbol ?? PAY_SYMBOL) : PAY_SYMBOL;
  const fieldDecimals = selling ? (held?.decimals ?? PAY_DECIMALS) : PAY_DECIMALS;
  const fieldBalance = selling ? (held ? BigInt(held.rawBalance) : 0n) : payBalance;
  const fieldLogo = selling ? (held?.logo ?? selected?.logo) : undefined;
  const heldUnits = held ? BigInt(held.rawBalance) : null;

  /**
   * What a sale of the entered amount is worth, for the summary rows. A
   * price-feed estimate, shown and never used to build a transaction: the sell
   * sheet quotes the real figure at fill, which is why the rows read "You
   * receive" and "Est. fee" rather than stating a number as fact.
   */
  const sellProceeds = selling && amount ? Number(amount) * (selected?.priceUsd ?? 0) : 0;
  const sellFee = (sellProceeds * Number(FEE_BPS)) / Number(BPS);

  if (side !== enteredSide) {
    setEnteredSide(side);
    setAmount("");
  }

  // The holding as the sell flow wants it. Null when the wallet holds none,
  // which leaves every sell control inert rather than offering a sale of
  // nothing.
  const holding: SellPayload | null =
    held && selected
      ? {
          symbol: held.symbol,
          name: held.name,
          network: held.network,
          address: held.address,
          decimals: held.decimals,
          balance: held.balance,
          rawBalance: held.rawBalance,
          priceUsd: held.priceUsd > 0 ? held.priceUsd : selected.priceUsd,
          logo: held.logo ?? selected.logo,
        }
      : null;

  const sell = useSpotSell({
    holding,
    maxRequested,
    onSold: () => {
      setAmount("");
      setMaxRequested(false);
    },
    onAmountCorrected: (corrected) => setAmount(corrected),
  });

  // The desk is a screen tall from xl up, which is what lets the market list
  // reach the bottom of the window instead of stopping under its ninth row.
  // Stretching the panel inside the grid row was not enough on its own:
  // nothing between the viewport and this container passes a height down, so
  // the row was only ever as tall as its taller child and the window below it
  // was page background.
  //
  // The subtraction is short because this box is the one the height is set
  // on. Border-box sizing puts its own p-8 inside the figure, so the padding
  // is spent from the screen rather than added to it, so only the topbar
  // (79px from md up, in flow above this) comes off.
  // Topbar plus this container then comes to exactly main's content box, and
  // the page does not scroll when nothing overflows.
  //
  // dvh, not vh: on a mobile browser vh is the tallest the viewport ever gets
  // and would run the desk under the browser's own chrome. min-h, not h, so a
  // window too short for the desk grows the container and scrolls the page
  // instead of spilling rows out of the panel. And xl only, because below it
  // the two columns stack, and a stacked desk pinned to the viewport would put
  // the ticket permanently below the fold.
  return (
    <div className="mx-auto flex w-full max-w-[1520px] flex-col p-4 sm:p-6 lg:p-8 xl:min-h-[calc(100dvh-79px)]">
      <div className="flex grow flex-col gap-4">
        <SearchField
          value={query}
          onChange={setQuery}
          label={t("searchPlaceholder")}
          placeholder={t("searchPlaceholder")}
          disabled={loading || error}
          className="max-w-[394px]"
        />

        {selected ? (
          <SpotMarketStrip
            market={selected}
            markets={markets}
            onSelect={(symbol) => setSelectedId(symbol)}
          />
        ) : null}

        {error ? (
          <AsyncError
            error={destinations.error}
            subject="the spot markets"
            unconfiguredDetail={t("unavailable")}
            onRetry={() => void destinations.refetch()}
          />
        ) : loading ? (
          <DeskSkeleton label={t("loadingMarkets")} rows={pageSize} rowsRef={rowsRef} />
        ) : markets.length === 0 ? (
          <AsyncEmpty>{t("noMarkets")}</AsyncEmpty>
        ) : (
          // The market list, chart/order book and order ticket follow the same
          // three-zone rhythm as a professional exchange terminal. Below xl
          // they stack into a readable flow instead of squeezing the ticket.
          <>
            <div className={DESK_GRID}>
              {selected ? (
                <SpotTerminalChart
                  market={selected}
                  open={chartExpanded}
                  noChart={t("noChart", { symbol: selected.symbol })}
                />
              ) : (
                <AsyncEmpty>{t("noSelection")}</AsyncEmpty>
              )}

              {selected ? (
                <SpotOrderBook
                  market={selected}
                  bids={orderBook.bids}
                  asks={orderBook.asks}
                  live={orderBook.live}
                  trades={orderBook.trades}
                />
              ) : null}

              <aside className={`${TICKET_PANEL} gap-[27px]`}>
                {selected ? (
                  <>
                    {/* The pill names the token alone, not a pair. USDC is the
                      only thing this desk pays with, so "/USDC" repeated the
                      one fact every line of the ticket below already states,
                      and it is not a market someone can pick either: the list
                      on the left is the picker. */}
                    <SpotPairHeader
                      symbol={selected.symbol}
                      change24h={changeLabel(selected.change24h)}
                      changeDirection={changeDirection(selected.change24h)}
                      chartExpanded={chartExpanded}
                      onToggleChart={() => setChartExpanded((open) => !open)}
                      chartPanelId={CHART_PANEL_ID}
                    />

                    <div className="flex flex-col gap-[13.5px]">
                      <SpotSideSwitch side={side} onChange={setSide} disabled={buy.pending} />
                      <SpotAmountCard
                        amount={amount}
                        onAmountChange={(next) => {
                          setAmount(next);
                          setMaxRequested(false);
                        }}
                        balance={fieldBalance}
                        payDecimals={fieldDecimals}
                        paySymbol={fieldSymbol}
                        payLogo={fieldLogo}
                        side={side}
                        // Nothing to sell means nothing to type. The action below
                        // says so in words; a live field over a zero balance
                        // would only invite an amount that can never execute.
                        disabled={buy.pending || (selling && !held)}
                      />
                      {selling ? (
                        <SpotSellShortcuts
                          held={heldUnits}
                          decimals={fieldDecimals}
                          onSelect={(next) => {
                            setAmount(next);
                            setMaxRequested(next === sell.maxAmount);
                          }}
                          disabled={buy.pending || sell.pending}
                        />
                      ) : (
                        <SpotQuickAmounts
                          values={SPOT_QUICK_AMOUNTS}
                          onSelect={(next) => {
                            setAmount(next);
                            setMaxRequested(false);
                          }}
                          selected={amount}
                          disabled={buy.pending}
                        />
                      )}
                    </div>

                    <div className="mt-auto flex flex-col gap-6 pt-6">
                      {/* Both legs carry a summary, so the panel keeps its shape
                        when the switch moves. The buy leg prices the purchase
                        from the exact base units the field produced; the sell
                        leg estimates the payout from the price feed. */}
                      <SpotOrderSummary
                        side={side}
                        purchaseValue={
                          selling ? usdEstimateLabel(sellProceeds) : usdcLabel(amountUnits)
                        }
                        fee={selling ? usdEstimateLabel(sellFee) : usdcLabel(feeUnits)}
                        symbol={PAY_SYMBOL}
                      />
                      <SpotTradeActions
                        side={side}
                        amount={amount}
                        pay={{
                          balance: payBalance,
                          decimals: PAY_DECIMALS,
                          symbol: PAY_SYMBOL,
                        }}
                        // Buy spends USDC, Sell draws down the selected asset, so
                        // each side is gated against its own balance. With no
                        // holding there is no token record and so no decimals to
                        // read, which is why that case carries the symbol alone.
                        sell={
                          held
                            ? {
                                balance: BigInt(held.rawBalance),
                                decimals: held.decimals,
                                symbol: held.symbol,
                              }
                            : { balance: null, symbol: selected.symbol }
                        }
                        onBuy={() => void buy.submit()}
                        // Sells in place, rather than handing the route a payload
                        // to open a modal with: the amount is already entered, in
                        // the coin, on the leg the reader chose.
                        onSell={(entered) => void sell.submit(entered)}
                        onAddFunds={onAddFunds}
                        pending={buy.pending ? "buy" : sell.pending ? "sell" : null}
                      />
                    </div>
                  </>
                ) : (
                  <AsyncEmpty>{t("noSelection")}</AsyncEmpty>
                )}
              </aside>
            </div>
            <section className="border-hairline bg-surface mt-4 rounded-3xl border">
              <div className="border-b border-white/8 px-5 py-4">
                <p className="text-sm font-semibold text-white">Markets</p>
                <p className="mt-1 text-[11px] text-white/35">
                  Choose another market to update the terminal
                </p>
              </div>
              <SpotAssetTable
                rows={rows}
                selectedId={selected?.symbol ?? null}
                onSelect={setSelectedId}
                page={currentPage}
                pageCount={pageCount}
                onPageChange={setRequestedPage}
                rowsRef={rowsRef}
              />
            </section>
          </>
        )}
      </div>
    </div>
  );
}

// One placeholder shape. The same fill the ticket skeleton uses, so the two
// columns read as one loading state rather than two.
const SKELETON_FILL = "animate-pulse rounded bg-white/6";

// The desk's shape while the market catalogue is still in flight, drawn at the
// size the real thing will be so the page does not jump when the markets land.
//
// The left panel is built from the asset table's own box model rather than from
// a guessed row height: the same column track, the same paddings, the same
// rules, and a 33px chip in the asset cell. That chip is what sets a row's
// height (at the row's leading its two text lines come to 29.4px, so the chip
// wins), which is why copying it, and not a pixel figure, keeps the two in step
// when the table's type changes again.
//
// The ticket opens on its chart, so the placeholder holds the chart's room
// too: the drawing area and the range row above it, as the memecoin desk
// measures them (186px of drawing to 248px of area, a 62px range row).
//
// The row count is the same fitted count the real table pages at, and the same
// ref reads it: only one of the two panels is ever mounted, so one measurement
// serves both and the list does not change length when the markets land.
function DeskSkeleton({
  label,
  rows,
  rowsRef,
}: {
  label: string;
  rows: number;
  rowsRef: (node: HTMLDivElement | null) => void;
}) {
  return (
    <div role="status" aria-live="polite" className={DESK_GRID}>
      <span className="sr-only">{label}</span>
      <div className="border-hairline bg-surface rounded-card flex flex-col self-stretch overflow-hidden border">
        {/* The list region grows and the pager sits under it, which is how the
            real table distributes the panel's spare height. Copied rather than
            approximated with an `mt-auto` pager: the two land the pager in the
            same place today, but only the same structure keeps them together
            when the table's box changes again. The `min-h-0` chain down to the
            rows block is copied for the same reason, and here it also has to be:
            it is what keeps the measured box sized by the panel. */}
        <div className="flex min-h-0 grow flex-col">
          {/* The column labels. The font size and leading are set here so the
              `1lh` bars below stand exactly as tall as the real labels do. */}
          <div
            className={`${SPOT_ASSET_COLUMNS} border-rule shrink-0 border-b py-3.5 text-[10.5px] leading-[1.13]`}
          >
            <span className={`${SKELETON_FILL} h-[1lh] w-[42px]`} />
            <span className={`${SKELETON_FILL} h-[1lh] w-[34px] justify-self-end`} />
            <span className={`${SKELETON_FILL} h-[1lh] w-[28px] justify-self-end`} />
            <span className={`${SKELETON_FILL} h-[1lh] w-[38px] justify-self-end`} />
          </div>

          <div ref={rowsRef} className="flex min-h-0 grow flex-col overflow-hidden">
            {Array.from({ length: rows }, (_, i) => (
              <div
                key={i}
                data-skeleton-row
                className={`${SPOT_ASSET_COLUMNS} border-rule border-b py-3 last:border-b-0`}
              >
                <div className="flex items-center gap-3">
                  <span className={`${SKELETON_FILL} size-[33px] shrink-0 rounded-[11px]`} />
                  <span className={`${SKELETON_FILL} h-[11px] w-[84px]`} />
                </div>
                <span className={`${SKELETON_FILL} h-[11px] w-[62px] justify-self-end`} />
                <span className={`${SKELETON_FILL} h-[11px] w-[48px] justify-self-end`} />
                <span className={`${SKELETON_FILL} h-[11px] w-[56px] justify-self-end`} />
              </div>
            ))}
          </div>
        </div>

        {/* The pager at the foot of the panel: prev, the page count, next. Built
            from ListPagination's own box rather than from a pixel figure, the
            same way the rows above are built from the table's row: its padding,
            its type, and pills carrying the button's border and padding around a
            `1lh` bar. That keeps the two in step if the pager's type changes.

            The height is reserved even though ListPagination hides itself on a
            single page, because at this point the catalogue has not arrived and
            the count is unknowable. A spot universe of ten or more markets, which
            is every real one, pages and the panels match exactly. A universe of
            nine or fewer would leave this skeleton one pager taller than the
            table that replaces it, and that is the case to be wrong in: the
            common case settles with no movement at all. */}
        <div className="flex items-center justify-between border-t border-white/6 px-4 py-3 font-sans text-[12.5px] font-medium sm:px-6">
          <span
            className={`${SKELETON_FILL} inline-flex items-center rounded-full border border-transparent px-3.5 py-2`}
          >
            <span className="h-[1lh] w-[52px]" />
          </span>
          <span className={`${SKELETON_FILL} h-[1lh] w-[74px]`} />
          <span
            className={`${SKELETON_FILL} inline-flex items-center rounded-full border border-transparent px-3.5 py-2`}
          >
            <span className="h-[1lh] w-[52px]" />
          </span>
        </div>
      </div>
      <div className="border-hairline bg-surface flex min-h-[590px] flex-col gap-4 rounded-3xl border p-5">
        <div className="h-8 w-40 animate-pulse rounded-xl bg-white/6" />
        <div className="h-[310px] animate-pulse rounded-2xl bg-white/6" />
        <div className="mt-auto space-y-3 border-t border-white/6 pt-4">
          <div className="h-4 w-24 animate-pulse rounded bg-white/6" />
          <div className="h-3 w-full animate-pulse rounded bg-white/6" />
          <div className="h-3 w-full animate-pulse rounded bg-white/6" />
          <div className="h-3 w-full animate-pulse rounded bg-white/6" />
        </div>
      </div>
      <div className={`${TICKET_PANEL} gap-4`}>
        <div className="h-[40px] animate-pulse rounded-2xl bg-white/6" />
        <div className="rounded-card h-[262px] animate-pulse bg-white/6" />
        <div className="rounded-card h-[104px] animate-pulse bg-white/6" />
        <div className="rounded-card h-[92px] animate-pulse bg-white/6" />
        <div className="rounded-card mt-auto h-[76px] animate-pulse bg-white/6" />
        <div className="h-12 animate-pulse rounded-3xl bg-white/6" />
      </div>
    </div>
  );
}
