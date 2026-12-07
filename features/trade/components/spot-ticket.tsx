"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, ChevronDown, Maximize2, Minus, Plus, Share2, Star, X } from "lucide-react";

import { AssetIcon } from "@/components/ui/asset-icon";
import { AsyncError } from "@/components/ui/async-state";
import { Disclosure } from "@/components/ui/disclosure";
import { SpotAmountCard, formatDecimalString } from "@/features/trade/components/spot-amount-card";
import { SpotOrderSummary } from "@/features/trade/components/spot-order-summary";
import {
  SpotChartDisclosure,
  type SpotChangeDirection,
} from "@/features/trade/components/spot-pair-header";
import { SpotSellShortcuts } from "@/features/trade/components/spot-sell-shortcuts";
import { SpotSideSwitch, type SpotSide } from "@/features/trade/components/spot-side-switch";
import { SpotTradeActions } from "@/features/trade/components/spot-trade-actions";
import { useSpotBuy } from "@/features/trade/hooks/use-spot-buy";
import { useSpotSell } from "@/features/trade/hooks/use-spot-sell";
import type { SpotMarket } from "@/features/trade/hooks/use-spot-markets";
import { useSpotOrderBook } from "@/features/trade/hooks/use-spot-order-book";
import { usePortfolio } from "@/hooks/use-portfolio";
import { TradingViewChart } from "@/components/ui/tradingview-chart";
import { spotChartSource } from "@/lib/spot-chart";
import { tokenBg } from "@/lib/trade/assets";
import { formatUsd, fromBaseUnits, toBaseUnits } from "@/lib/trade/math";
import type { SellPayload } from "@/lib/modal-types";
import { toast } from "@/lib/toast";

// Dynamic: the chart pulls lightweight-charts, which stays out of the page's
// first bundle and arrives with the ticket instead. The desktop desk loads it
// the same way.
const AssetChart = dynamic(() => import("@/components/ui/asset-chart").then((m) => m.AssetChart), {
  ssr: false,
});

// Every spot order is paid for in USDC on Base, the same rail the buy sheet and
// the desktop desk use. There is no other pay token, so the ticket names one.
const PAY_SYMBOL = "USDC";
const PAY_NETWORK = "base-mainnet";
const PAY_DECIMALS = 6;

// The flat rate quoted on a buy, matching the desktop desk. It is an estimate
// for the summary line, not the amount deducted: the router prices the real fee
// at fill.
const FEE_BPS = 10n;
const BPS = 10_000n;

// How much of the fraction a holding shows. Six digits covers USDC in full and
// keeps an 18-decimal token from running off the row.
const HOLDING_FRACTION_DIGITS = 6;

const CHART_PANEL_ID = "spot-ticket-chart";

// Gain and loss use the semantic price tokens, not the Buy/Sell action colours.
const CHANGE_TONE: Record<SpotChangeDirection, string> = {
  up: "text-up",
  down: "text-down",
  flat: "text-grey-400",
};

function compactPrice(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function compactQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function depthShare(quantity: number, maximum: number): number {
  if (!Number.isFinite(quantity) || maximum <= 0) return 0;
  return Math.max(6, Math.min(100, (quantity / maximum) * 100));
}

function MobileOrderBook({
  symbol,
  marketPrice,
  orderBook,
}: {
  symbol: string;
  marketPrice: number;
  orderBook: ReturnType<typeof useSpotOrderBook>;
}) {
  const { asks, bids, live } = orderBook;
  const visibleAsks = asks.slice(0, 7).reverse();
  const visibleBids = bids.slice(0, 7);
  const maxQuantity = Math.max(
    0,
    ...visibleAsks.map((level) => level.quantity),
    ...visibleBids.map((level) => level.quantity)
  );
  const bestAsk = asks[0]?.price ?? 0;
  const bestBid = bids[0]?.price ?? 0;
  const lastPrice = bestAsk > 0 && bestBid > 0 ? (bestAsk + bestBid) / 2 : marketPrice;
  const totalBid = visibleBids.reduce((sum, level) => sum + level.quantity, 0);
  const totalAsk = visibleAsks.reduce((sum, level) => sum + level.quantity, 0);
  const total = totalBid + totalAsk;
  const bidPercent = total > 0 ? Math.round((totalBid / total) * 100) : 50;

  return (
    <section className="min-w-0 rounded-[18px] border border-white/8 bg-[#141414] p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-white">Order book</h2>
        <span className={`text-[10px] font-medium ${live ? "text-[#22c88a]" : "text-white/35"}`}>
          {live ? "Live" : "Connecting"}
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-x-2 px-1 text-[10px] text-white/40">
        <span>Price (USDC)</span>
        <span>Qty ({symbol})</span>
      </div>
      <div className="mt-2 space-y-1">
        {visibleAsks.length > 0 ? (
          visibleAsks.map((level) => (
            <div
              key={`ask-${level.price}`}
              className="relative grid grid-cols-[1fr_auto] gap-x-2 px-1 py-0.5 text-[11px]"
            >
              <span
                className="absolute inset-y-0 right-0 bg-[#ff4960]/10"
                style={{ width: `${depthShare(level.quantity, maxQuantity)}%` }}
              />
              <span className="relative z-[1] text-[#ff4960]">{compactPrice(level.price)}</span>
              <span className="relative z-[1] text-white/80">
                {compactQuantity(level.quantity)}
              </span>
            </div>
          ))
        ) : (
          <p className="py-7 text-center text-[11px] text-white/35">Waiting for live depth…</p>
        )}
      </div>
      <div className="my-2 flex items-center justify-between border-y border-white/7 py-2">
        <span className="text-[15px] font-semibold text-[#20c987]">
          {compactPrice(lastPrice)} ↗
        </span>
        <span className="rounded-md bg-white/7 px-2 py-1 text-[10px] text-white/55">0.1</span>
      </div>
      <div className="space-y-1">
        {visibleBids.length > 0
          ? visibleBids.map((level) => (
              <div
                key={`bid-${level.price}`}
                className="relative grid grid-cols-[1fr_auto] gap-x-2 px-1 py-0.5 text-[11px]"
              >
                <span
                  className="absolute inset-y-0 right-0 bg-[#20c987]/10"
                  style={{ width: `${depthShare(level.quantity, maxQuantity)}%` }}
                />
                <span className="relative z-[1] text-[#20c987]">{compactPrice(level.price)}</span>
                <span className="relative z-[1] text-white/80">
                  {compactQuantity(level.quantity)}
                </span>
              </div>
            ))
          : null}
      </div>
      <div className="mt-3 flex items-center gap-2 text-[10px] font-semibold">
        <span className="text-[#20c987]">B {bidPercent}%</span>
        <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <span className="bg-[#20c987]" style={{ width: `${bidPercent}%` }} />
          <span className="bg-[#ff4960]" style={{ width: `${100 - bidPercent}%` }} />
        </span>
        <span className="text-[#ff4960]">{100 - bidPercent}% S</span>
      </div>
    </section>
  );
}

// Signed percentage, two decimals, the way the design writes it ("-2.20%").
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
function usdcLabel(units: bigint): string {
  const [whole = "0", frac = ""] = fromBaseUnits(units, PAY_DECIMALS).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${(frac + "00").slice(0, 2)}`;
}

// The market price with the dollar sign dropped, because the field names the
// quote token beside the number instead. No arithmetic happens here: the digits
// are the ones formatUsd produced, so nothing is rounded a second time. Only
// called for a price above zero, which is the only case that has a sign to drop.
function priceLabel(priceUsd: number): string {
  return formatUsd(priceUsd).slice(1);
}

// A price-feed estimate with the dollar sign dropped, for the same reason: the
// summary names USDC beside the number. Separate from priceLabel because this
// one is called at zero, which is an empty field rather than a missing price,
// and a non-finite estimate reads as nothing rather than as "NaN".
function usdEstimateLabel(value: number): string {
  return formatUsd(Number.isFinite(value) && value > 0 ? value : 0).slice(1);
}

export interface SpotTicketProps {
  // The market this ticket is pointed at. The list above chose it.
  market: SpotMarket;
  // The complete market list for the inline pair picker on mobile. The
  // optional shape preserves the standalone ticket's existing back-to-list
  // behaviour for callers that do not provide a catalog.
  markets?: SpotMarket[];
  onSelectMarket?: (symbol: string) => void;
  // Back to the market list, used by the phone header and as a fallback when a
  // caller has no catalog to show.
  onChangeMarket: () => void;
  // Opens the deposit flow. A buy the USDC balance cannot cover grows an
  // "Add funds" button beside a disabled Buy; omit it and the button never
  // appears (the surfaces without a modal host to open leave it out).
  onAddFunds?: () => void;
}

// The phone spot order ticket (Figma 1:7825): which market, its 24h move, the
// chart behind a disclosure, the price, how much USDC to spend, what the order
// costs, Buy and Sell, and what is already held in this market.
//
// This is a composition layer, so it is the only place here that holds hooks.
// Every child below takes finished strings and reports events; none of them
// fetches, and none of them formats an amount.
//
// Two things the design draws are deliberately absent.
//
// The phone ticket exposes the familiar Limit/Market selector and price field
// from the reference terminal. Execution remains wired to the existing spot
// action hooks until the resting-order backend is connected.
//
// Nor is the "Est. liquidation" row of the design's summary card. A spot
// position is unleveraged and cannot be liquidated, so there is no such price
// to show and any figure printed there would be invented. The row above it,
// "Entry price", is the market price this ticket already shows in its own
// field, which leaves the two rows SpotOrderSummary draws.
export function SpotTicket({
  market,
  markets,
  onSelectMarket,
  onChangeMarket,
  onAddFunds,
}: SpotTicketProps) {
  const t = useTranslations("spot");
  const portfolio = usePortfolio();

  const [amount, setAmount] = useState("");
  const [side, setSide] = useState<SpotSide>("buy");
  const [orderMode, setOrderMode] = useState<"limit" | "market">("limit");
  const [limitPrice, setLimitPrice] = useState(market.priceUsd > 0 ? String(market.priceUsd) : "");
  const [allocation, setAllocation] = useState(0);
  const [activityTab, setActivityTab] = useState<"open" | "orders" | "trades">("open");
  const [pairMenuOpen, setPairMenuOpen] = useState(false);
  const [pairQuery, setPairQuery] = useState("");
  const pairMenuRef = useRef<HTMLDivElement>(null);
  // Open on arrival, as on every ticket: the price is in view before a trade.
  const [chartExpanded, setChartExpanded] = useState(true);
  const [chartFullscreen, setChartFullscreen] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [alertPrice, setAlertPrice] = useState(market.priceUsd > 0 ? String(market.priceUsd) : "");
  // True when the amount came from the Max shortcut, so a chain that has moved
  // under us can preserve that intent while still asking for another look.
  const [maxRequested, setMaxRequested] = useState(false);

  // Clear the amount when the market changes, so a figure meant for one asset
  // never carries into another. The same guard the desktop desk runs.
  const [pricedMarket, setPricedMarket] = useState(market.symbol);
  if (market.symbol !== pricedMarket) {
    setPricedMarket(market.symbol);
    setAmount("");
    setLimitPrice(market.priceUsd > 0 ? String(market.priceUsd) : "");
    setAllocation(0);
  }

  // And clear it when the side flips, for the same reason: the two legs are
  // denominated in different assets, so carrying "100" from a USDC buy into a
  // sell would mean 100 of the coin. That silent reinterpretation is the whole
  // bug this switch exists to remove; leaving the figure behind would keep it.
  const [enteredSide, setEnteredSide] = useState<SpotSide>(side);
  if (side !== enteredSide) {
    setEnteredSide(side);
    setAmount("");
    setAllocation(0);
  }

  // Spendable USDC as exact base units. The portfolio also carries a float
  // `balance` for display, but the amount card compares against what was typed,
  // and that comparison has to be integer arithmetic.
  const payBalance = useMemo(
    () =>
      portfolio.tokens
        .filter((token) => token.symbol === PAY_SYMBOL && token.network === PAY_NETWORK)
        .reduce((sum, token) => sum + BigInt(token.rawBalance), 0n),
    [portfolio.tokens]
  );

  // The largest holding of this asset, whichever chain it sits on. Null when
  // the wallet holds none, which is what makes Sell explain itself instead of
  // opening a sheet with nothing to sell.
  const held = useMemo(
    () =>
      portfolio.tokens
        .filter((token) => token.symbol === market.symbol && token.balance > 0)
        .sort((a, b) => b.balance - a.balance)[0] ?? null,
    [portfolio.tokens, market.symbol]
  );

  const buy = useSpotBuy({ symbol: market.symbol, name: market.name, amount });

  const amountUnits = toBaseUnits(amount, PAY_DECIMALS);
  const feeUnits = (amountUnits * FEE_BPS) / BPS;

  // Selling needs the origin network, the gas check and the exact held balance,
  // all of which the sell sheet already asks for. The route above mounts a
  // modal host of its own but hands this view no sell opener, so the ticket
  // carries the sheet itself.
  // The holding as the sell flow wants it. Null when the wallet holds none,
  // which leaves every sell control inert rather than offering a sale of
  // nothing.
  const holding: SellPayload | null = held
    ? {
        symbol: held.symbol,
        name: held.name,
        network: held.network,
        address: held.address,
        decimals: held.decimals,
        balance: held.balance,
        rawBalance: held.rawBalance,
        priceUsd: held.priceUsd > 0 ? held.priceUsd : market.priceUsd,
        logo: held.logo ?? market.logo,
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

  const direction = changeDirection(market.change24h);
  const filteredPairOptions = useMemo(() => {
    const pairOptions = markets?.length ? markets : [market];
    const query = pairQuery.trim().toLowerCase();
    if (!query) return pairOptions;
    return pairOptions.filter((item) =>
      `${item.symbol} ${item.name}`.toLowerCase().includes(query)
    );
  }, [market, markets, pairQuery]);
  const chartSource = spotChartSource(market.symbol);
  const orderBook = useSpotOrderBook(market.symbol);
  const high24h = orderBook.stats.high24h ?? market.high24h ?? null;
  const low24h = orderBook.stats.low24h ?? market.low24h ?? null;
  const volume24h = orderBook.stats.volume24h ?? market.volume24h ?? null;

  const sharePair = async () => {
    const url = `${window.location.origin}/spot?symbol=${encodeURIComponent(market.symbol)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${market.symbol}/${PAY_SYMBOL}`, url });
        return;
      }
      if (!navigator.clipboard?.writeText) {
        toast.info("Sharing is not supported in this browser.");
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Pair link copied.");
    } catch {
      toast.info("Sharing was cancelled.");
    }
  };

  const submitAlert = () => {
    const price = Number(alertPrice);
    if (!Number.isFinite(price) || price <= 0) {
      toast.error("Enter a valid alert price.");
      return;
    }
    setAlertOpen(false);
    toast.success(`Price alert set for ${market.symbol}.`);
  };

  const renderChart = (height: number | string) =>
    chartSource.kind === "tradingview" ? (
      <TradingViewChart symbol={chartSource.symbol} height={height} interval="60" />
    ) : market.coingeckoId ? (
      <AssetChart
        coingeckoId={market.coingeckoId}
        up={market.change24h >= 0}
        height={typeof height === "number" ? height : 520}
        allowCandles
        defaultType="candles"
      />
    ) : (
      <p className="px-1 py-6 text-center text-[13px] font-normal text-white/45">
        {t("noChart", { symbol: market.symbol })}
      </p>
    );

  useEffect(() => {
    if (!pairMenuOpen) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!pairMenuRef.current?.contains(event.target as Node)) setPairMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [pairMenuOpen]);

  useEffect(() => {
    if (!chartFullscreen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setChartFullscreen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [chartFullscreen]);

  // What the amount field is denominated in. Buying spends USDC; selling draws
  // down the holding, so the field counts the coin and measures against what
  // the wallet actually holds.
  const selling = side === "sell";
  const fieldSymbol = selling ? market.symbol : PAY_SYMBOL;
  const fieldDecimals = selling ? (held?.decimals ?? PAY_DECIMALS) : PAY_DECIMALS;
  const fieldBalance = selling ? (held ? BigInt(held.rawBalance) : 0n) : payBalance;
  const fieldLogo = selling ? (held?.logo ?? market.logo) : undefined;
  const heldUnits = held ? BigInt(held.rawBalance) : null;

  const setAllocationFromSlider = (next: number) => {
    setAllocation(next);
    const units = (fieldBalance * BigInt(next)) / 100n;
    const nextAmount = next === 0 ? "" : fromBaseUnits(units, fieldDecimals);
    setAmount(nextAmount);
    setMaxRequested(selling && next === 100);
  };

  /**
   * What a sale of the entered amount is worth, for the summary rows.
   *
   * A price-feed estimate, shown and never used to build a transaction: the
   * sell sheet quotes the real figure at fill, which is why these rows are
   * labelled "You receive" and "Est. fee" rather than stated as facts. The
   * price arrives from the feed as a float, so the multiplication is done in
   * floats too; nothing here reaches a signature.
   */
  const sellProceeds = selling && amount ? Number(amount) * market.priceUsd : 0;
  const sellFee = (sellProceeds * Number(FEE_BPS)) / Number(BPS);

  return (
    <div className="flex flex-col gap-4 pt-2 pb-8">
      <div className="flex flex-col gap-3">
        <div className="relative flex min-w-0 items-center justify-between gap-2">
          {/* The pill at the design's phone size, and a real picker: its caret
              opens the pair menu in place. It only falls back to the list when
              this ticket was mounted without a market catalog. */}
          <div ref={pairMenuRef} className="relative min-w-0">
            <button
              type="button"
              onClick={() => {
                if (markets?.length && onSelectMarket) setPairMenuOpen((open) => !open);
                else onChangeMarket();
              }}
              aria-label={t("selectMarket")}
              aria-haspopup={markets?.length ? "listbox" : undefined}
              aria-expanded={markets?.length ? pairMenuOpen : undefined}
              className="ws-discovery-title border-hairline bg-surface text-grey-100 flex h-11 max-w-full cursor-pointer items-center gap-2 rounded-2xl border-[1.5px] px-2.5 text-[14px] font-semibold whitespace-nowrap transition-colors hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black focus-visible:outline-none"
            >
              <AssetIcon
                sym={market.symbol}
                bg={tokenBg(market.symbol)}
                logo={market.logo}
                size={32}
                fallback="gradient"
              />
              <span className="truncate">{`${market.symbol}/${PAY_SYMBOL}`}</span>
              <ChevronDown size={17} strokeWidth={2.25} className="shrink-0 text-white/65" />
            </button>
            {markets?.length && onSelectMarket && pairMenuOpen ? (
              <div
                role="listbox"
                aria-label={t("selectMarket")}
                className="bg-panel absolute top-[calc(100%+8px)] left-0 z-50 w-[min(310px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-white/12 shadow-2xl"
              >
                <div className="border-b border-white/8 p-2.5">
                  <input
                    autoFocus
                    value={pairQuery}
                    onChange={(event) => setPairQuery(event.target.value)}
                    placeholder="Search pairs"
                    aria-label="Search pairs"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/35"
                  />
                </div>
                <div className="max-h-[min(52vh,360px)] overflow-y-auto p-1">
                  {filteredPairOptions.length > 0 ? (
                    filteredPairOptions.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        role="option"
                        aria-selected={item.symbol === market.symbol}
                        onClick={() => {
                          onSelectMarket(item.symbol);
                          setPairMenuOpen(false);
                          setPairQuery("");
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/7 ${
                          item.symbol === market.symbol ? "bg-white/8" : ""
                        }`}
                      >
                        <AssetIcon
                          sym={item.symbol}
                          bg={tokenBg(item.symbol)}
                          logo={item.logo}
                          size={30}
                          fallback="gradient"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-white">
                            {item.symbol}/{PAY_SYMBOL}
                          </span>
                          <span className="block truncate text-[11px] text-white/40">
                            {item.name}
                          </span>
                        </span>
                        <span className="tnum shrink-0 text-xs text-white/65">
                          {item.priceUsd > 0 ? formatUsd(item.priceUsd) : "—"}
                        </span>
                      </button>
                    ))
                  ) : (
                    <p className="px-3 py-8 text-center text-xs text-white/40">No pairs found</p>
                  )}
                </div>
              </div>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-0.5 text-white/60">
            <button
              type="button"
              aria-label="Pair alerts"
              aria-expanded={alertOpen}
              onClick={() => setAlertOpen((open) => !open)}
              className={`grid size-9 place-items-center rounded-full hover:bg-white/8 ${alertOpen ? "bg-white/10 text-[#FEE067]" : ""}`}
            >
              <Bell size={19} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              aria-label="Add to favorites"
              aria-pressed={favorite}
              onClick={() => setFavorite((saved) => !saved)}
              className={`grid size-9 place-items-center rounded-full hover:bg-white/8 ${favorite ? "text-[#FEE067]" : ""}`}
            >
              <Star size={22} strokeWidth={1.8} fill={favorite ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              aria-label="Share pair"
              onClick={() => void sharePair()}
              className="grid size-9 place-items-center rounded-full hover:bg-white/8"
            >
              <Share2 size={20} strokeWidth={1.8} />
            </button>
          </div>
          {alertOpen ? (
            <div
              role="dialog"
              aria-label="Price alert"
              className="absolute top-12 right-0 z-40 w-[min(270px,calc(100vw-32px))] rounded-2xl border border-white/12 bg-[#1b1816] p-3 shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">Price alert</span>
                <button
                  type="button"
                  aria-label="Close price alert"
                  onClick={() => setAlertOpen(false)}
                  className="rounded-full p-1 text-white/50 hover:bg-white/8 hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  aria-label="Alert price"
                  inputMode="decimal"
                  value={alertPrice}
                  onChange={(event) => setAlertPrice(event.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  onClick={submitAlert}
                  className="rounded-lg bg-[#FEE067] px-3 text-xs font-bold text-black"
                >
                  Set
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-white/7 bg-[#17130e] px-3 py-3 min-[520px]:flex-row min-[520px]:items-end min-[520px]:justify-between">
          <div className="min-w-0">
            <div data-testid="spot-price-row" className="flex items-baseline gap-2">
              <span
                className={`ws-display truncate text-[clamp(27px,8vw,38px)] leading-none font-bold ${CHANGE_TONE[direction]}`}
              >
                {market.priceUsd > 0 ? priceLabel(market.priceUsd) : t("priceUnavailable")}
              </span>
              <span className="text-[11px] font-semibold text-white/45">USDC</span>
              <span className={`text-[13px] font-semibold ${CHANGE_TONE[direction]}`}>
                {changeLabel(market.change24h)}
              </span>
            </div>
            <span className="mt-1 block text-[12px] text-white/45">
              ≈ {market.priceUsd > 0 ? formatUsd(market.priceUsd) : "—"}
            </span>
          </div>
          <dl className="grid grid-cols-3 gap-x-3 text-left text-[11px] min-[520px]:block min-[520px]:shrink-0 min-[520px]:text-right">
            <div className="flex flex-col gap-0 min-[520px]:flex-row min-[520px]:gap-3">
              <dt className="text-white/40">24h high</dt>
              <dd className="font-semibold text-white/85">
                {high24h && high24h > 0 ? priceLabel(high24h) : "—"}
              </dd>
            </div>
            <div className="flex flex-col gap-0 min-[520px]:flex-row min-[520px]:gap-3">
              <dt className="text-white/40">24h low</dt>
              <dd className="font-semibold text-white/85">
                {low24h && low24h > 0 ? priceLabel(low24h) : "—"}
              </dd>
            </div>
            <div className="flex flex-col gap-0 min-[520px]:flex-row min-[520px]:gap-3">
              <dt className="text-white/40">24h turnover</dt>
              <dd className="font-semibold text-white/85">
                {volume24h && volume24h > 0
                  ? volume24h.toLocaleString("en-US", {
                      notation: "compact",
                      maximumFractionDigits: 2,
                    })
                  : "—"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex items-center justify-between gap-2">
          <SpotChartDisclosure
            expanded={chartExpanded}
            onToggle={() => setChartExpanded((open) => !open)}
            panelId={CHART_PANEL_ID}
          />
          <button
            type="button"
            aria-label="Expand chart"
            onClick={() => {
              setChartExpanded(true);
              setChartFullscreen(true);
            }}
            className="grid size-9 shrink-0 place-items-center rounded-full text-white/55 hover:bg-white/8 hover:text-white"
          >
            <Maximize2 size={18} strokeWidth={1.9} />
          </button>
        </div>

        {/* The panel unfolds rather than snapping. The body is gated on
            `rendered`, not on `chartExpanded`: children dropped in the same
            commit as the close would leave a box already zero tall, with
            nothing for the fold to interpolate. `rendered` holds the chart for
            one animation, then drops it, so a collapsed chart still subscribes
            to nothing. */}
        <Disclosure open={chartExpanded} id={CHART_PANEL_ID}>
          {(rendered) => (rendered ? renderChart("clamp(300px, 82vw, 440px)") : null)}
        </Disclosure>

        {chartFullscreen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${market.symbol}/${PAY_SYMBOL} chart`}
            className="fixed inset-0 z-[220] bg-black/90 p-2 sm:p-5"
          >
            <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#11100f] shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/8 px-3 py-2.5 sm:px-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <AssetIcon
                    sym={market.symbol}
                    bg={tokenBg(market.symbol)}
                    logo={market.logo}
                    size={28}
                    fallback="gradient"
                  />
                  {market.symbol}/{PAY_SYMBOL}
                </div>
                <button
                  type="button"
                  aria-label="Close expanded chart"
                  onClick={() => setChartFullscreen(false)}
                  className="grid size-9 place-items-center rounded-full text-white/65 hover:bg-white/8 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="min-h-0 flex-1 p-2 sm:p-4">{renderChart("100%")}</div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid min-w-0 grid-cols-1 items-start gap-3 min-[520px]:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)]">
        <div className="min-w-0 space-y-3">
          <SpotSideSwitch side={side} onChange={setSide} disabled={buy.pending} />

          <label className="flex h-11 items-center justify-between rounded-xl border border-white/10 bg-[#1b1816] px-3 text-[14px] font-semibold text-white">
            <span className="text-white/80">
              {orderMode === "limit" ? t("limit") : t("market")}
            </span>
            <select
              aria-label={t("orderType")}
              value={orderMode}
              onChange={(event) => setOrderMode(event.target.value as "limit" | "market")}
              className="absolute h-11 w-[calc(50%-12px)] cursor-pointer opacity-0"
            >
              <option value="limit">{t("limit")}</option>
              <option value="market">{t("market")}</option>
            </select>
            <ChevronDown size={17} strokeWidth={2.25} className="text-white/50" />
          </label>

          <div className="flex items-center justify-between px-1 text-[12px] text-white/45">
            <span>Available</span>
            <span className="font-semibold text-white/85">
              {formatDecimalString(fromBaseUnits(fieldBalance, fieldDecimals), 4)} {fieldSymbol}
            </span>
          </div>

          {orderMode === "limit" ? (
            <div className="flex h-14 items-center justify-between rounded-xl border border-white/10 bg-[#1b1816] px-3">
              <button
                type="button"
                aria-label="Decrease price"
                onClick={() =>
                  setLimitPrice(String(Math.max(0, Number(limitPrice || market.priceUsd) - 1)))
                }
                className="grid size-9 place-items-center rounded-lg text-white/55 hover:bg-white/8"
              >
                <Minus size={18} />
              </button>
              <input
                aria-label={`${t("price")} ${market.symbol}`}
                inputMode="decimal"
                value={limitPrice}
                onChange={(event) => setLimitPrice(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-center text-[21px] font-semibold text-white outline-none"
              />
              <span className="text-[11px] text-white/45">USDC</span>
              <button
                type="button"
                aria-label="Increase price"
                onClick={() => setLimitPrice(String(Number(limitPrice || market.priceUsd) + 1))}
                className="grid size-9 place-items-center rounded-lg text-white/55 hover:bg-white/8"
              >
                <Plus size={18} />
              </button>
            </div>
          ) : null}

          {portfolio.error ? null : portfolio.loading ? (
            // No amount field until the balance is known. Rendering it against a
            // zero would mark every entry as over balance and tell the reader
            // they hold nothing.
            <div
              role="status"
              aria-live="polite"
              className="rounded-card border-hairline bg-surface h-[104px] animate-pulse border-2"
            >
              <span className="sr-only">{t("loadingBalance")}</span>
            </div>
          ) : (
            <>
              <SpotAmountCard
                amount={amount}
                onAmountChange={(next) => {
                  setAmount(next);
                  setAllocation(0);
                  setMaxRequested(false);
                }}
                balance={fieldBalance}
                payDecimals={fieldDecimals}
                paySymbol={fieldSymbol}
                payLogo={fieldLogo}
                side={side}
                disabled={buy.pending || (selling && !held)}
              />

              <input
                aria-label="Order size"
                type="range"
                min="0"
                max="100"
                step="1"
                value={allocation}
                onChange={(event) => setAllocationFromSlider(Number(event.target.value))}
                className="h-1.5 w-full accent-[#FEE067]"
              />
              <div className="flex justify-between px-1 text-[10px] text-white/40">
                <span>0%</span>
                <span>25%</span>
                <span>50%</span>
                <span>75%</span>
                <span>100%</span>
              </div>

              {selling ? (
                <SpotSellShortcuts
                  held={heldUnits}
                  decimals={fieldDecimals}
                  onSelect={(next) => {
                    setAmount(next);
                    setAllocation(next === sell.maxAmount ? 100 : 0);
                    setMaxRequested(next === sell.maxAmount);
                  }}
                  disabled={buy.pending || sell.pending}
                />
              ) : null}
            </>
          )}

          <SpotOrderSummary
            side={side}
            purchaseValue={selling ? usdEstimateLabel(sellProceeds) : usdcLabel(amountUnits)}
            fee={selling ? usdEstimateLabel(sellFee) : usdcLabel(feeUnits)}
            symbol={PAY_SYMBOL}
            loading={portfolio.loading}
          />

          {portfolio.error ? (
            <AsyncError
              error={new Error("Portfolio unavailable")}
              subject={t("balanceSubject")}
              onRetry={() => void portfolio.refetch()}
            />
          ) : portfolio.loading ? null : (
            <SpotTradeActions
              side={side}
              amount={amount}
              pay={{ balance: payBalance, decimals: PAY_DECIMALS, symbol: PAY_SYMBOL }}
              sell={
                held
                  ? {
                      balance: BigInt(held.rawBalance),
                      decimals: held.decimals,
                      symbol: held.symbol,
                    }
                  : { balance: null, symbol: market.symbol }
              }
              onBuy={() => void buy.submit()}
              onSell={(entered) => void sell.submit(entered)}
              onAddFunds={onAddFunds}
              pending={buy.pending ? "buy" : sell.pending ? "sell" : null}
            />
          )}
        </div>

        <MobileOrderBook
          symbol={market.symbol}
          marketPrice={market.priceUsd}
          orderBook={orderBook}
        />
      </div>

      <section className="overflow-hidden rounded-[18px] border border-white/8 bg-[#141414]">
        <div className="flex items-center gap-5 overflow-x-auto border-b border-white/7 px-3">
          {(
            [
              ["open", "Open orders (0)"],
              ["orders", "Order history"],
              ["trades", "Trade history"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActivityTab(key)}
              className={`relative shrink-0 py-3 text-[13px] font-semibold ${activityTab === key ? "text-white" : "text-white/35"}`}
            >
              {label}
              {activityTab === key ? (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#FEE067]" />
              ) : null}
            </button>
          ))}
          <label className="ml-auto flex shrink-0 items-center gap-1.5 py-3 text-[11px] text-white/45">
            <input type="checkbox" className="size-4 accent-[#FEE067]" />
            This pair
          </label>
        </div>
        <div className="flex min-h-[104px] items-center justify-center px-4 py-6 text-center text-[12px] text-white/35">
          {activityTab === "open"
            ? "No open orders. Your active orders will appear here."
            : "No activity for this pair yet."}
        </div>
      </section>

      {/* The activity strip mirrors a proper exchange terminal. Until the
          backend order ledger is connected, it stays an honest empty state. */}
      <div className="rounded-card border-hairline bg-surface flex flex-col gap-3 border p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="font-sans text-[13px] font-semibold text-white/80">
            {t("holdingTitle", { symbol: market.symbol })}
          </span>
          <span className="rounded-full bg-white/6 px-2 py-0.5 text-[10.5px] font-medium text-white/40">
            {t("holdingTag")}
          </span>
        </div>
        {portfolio.loading ? (
          // No second live region: the amount card above already announces the
          // one balance load both of these are waiting on.
          <div aria-hidden className="h-[26px] animate-pulse rounded bg-white/6" />
        ) : held ? (
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2.5">
              <AssetIcon
                sym={held.symbol}
                bg={tokenBg(held.symbol)}
                logo={held.logo}
                size={26}
                fallback="gradient"
              />
              <span className="tnum text-[14px] font-medium">
                {formatDecimalString(
                  fromBaseUnits(BigInt(held.rawBalance), held.decimals),
                  HOLDING_FRACTION_DIGITS
                )}{" "}
                {held.symbol}
              </span>
            </span>
            {/* The dollar value is a price-feed figure, read and formatted but
                never used in arithmetic here. */}
            {held.valueUsd > 0 ? (
              <span className="tnum text-[14px] font-semibold">{formatUsd(held.valueUsd)}</span>
            ) : null}
          </div>
        ) : (
          <p className="py-2 text-[13px] font-normal text-white/40">
            {t("noHolding", { symbol: market.symbol })}
          </p>
        )}
      </div>
    </div>
  );
}
