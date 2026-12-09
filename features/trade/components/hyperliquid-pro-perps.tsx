"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { usePortfolio } from "@/hooks/use-portfolio";
import { SignInButton } from "@/components/auth/sign-in-button";
import { TradingViewChart } from "@/components/ui/tradingview-chart";
import { HyperliquidAssetPicker } from "@/features/trade/components/hyperliquid-asset-picker";
import { ChartPanelShell } from "@/features/trade/components/chart-panel-shell";
import { LeverageDesktopLayout } from "@/features/trade/components/leverage-desktop-layout";
import { HyperliquidFundModal } from "@/features/trade/components/hyperliquid-fund-modal";
import { HyperliquidWithdrawModal } from "@/features/trade/components/hyperliquid-withdraw-modal";
import { HyperliquidPositionsList } from "@/features/trade/components/hyperliquid-positions-list";
import { HyperliquidOrdersList } from "@/features/trade/components/hyperliquid-orders-list";
import {
  PerpOrderTicket,
  type PerpOrderSide,
  type PerpMarginMode,
  type PerpTriggerProjectionView,
} from "@/features/trade/components/perp-order-ticket";
import { spotAmountStatus } from "@/features/trade/components/spot-amount-card";
import type { SpotOrderMode } from "@/features/trade/components/spot-order-mode-toggle";
import { useHyperliquidTrading } from "@/features/trade/hooks/use-hyperliquid-trading";
import { useHyperliquidMarketContexts } from "@/features/trade/hooks/use-hyperliquid-market-contexts";
import { useHyperliquidOrderBook } from "@/features/trade/hooks/use-hyperliquid-order-book";
import { useHyperliquidRecentTrades } from "@/features/trade/hooks/use-hyperliquid-recent-trades";
import { useHyperliquidMarketStats } from "@/features/trade/hooks/use-hyperliquid-market-stats";
import {
  estimateLiquidationPrice,
  tierZeroMaintenanceMarginRate,
  type LiquidationEstimate,
  type LiquidationMargin,
} from "@/features/trade/lib/liquidation";
import { tradingViewSymbolForAsset } from "@/features/trade/lib/hyperliquid-tradingview";
import {
  formatSignedPercent,
  formatUsd,
  inferBracketSide,
  openFee,
  projectTriggerPnl,
  toBaseUnits,
  formatCompactUsd,
} from "@/lib/trade/math";
import { friendlyError } from "@/lib/errors";
import { scrubVenue } from "@/features/trade/lib/venue-scrub";
import type { GatewayApiError } from "@/lib/api/envelope";
import {
  hlPairLabel,
  isBridgeMinimumDetails,
  isInsufficientMarginDetails,
  isRestingOrder,
  type HlOrderRow,
  type HlOrderSide,
  type HlPositionView,
  type HlTriggerKind,
} from "@/features/trade/lib/hyperliquid-types";

const PERPS_FUNDING_SCOPE = ["base-mainnet", "arb-mainnet"] as const;

// Hyperliquid rejects any order below this notional outright, so it is checked
// here too: a tiny order fails fast with a clear reason instead of round
// tripping to the venue first ("Order must have minimum value of $10"). The
// number moved across from HyperliquidOrderForm unchanged, and it applies to
// the POSITION's notional, not to the collateral posted.
const MIN_ORDER_NOTIONAL_USDC = 10;

// The collateral this desk posts is always USDC, at the venue's own precision.
const COLLATERAL_SYMBOL = "USDC";
const COLLATERAL_DECIMALS = 6;

function PerpsOrderBook({
  symbol,
  price,
  context,
}: {
  symbol: string;
  price: number;
  context: { fundingRate: string; openInterest: string; dayVolumeUsd: string } | null;
}) {
  const { book, loading, error } = useHyperliquidOrderBook(symbol);
  const { trades, loading: tradesLoading, error: tradesError } = useHyperliquidRecentTrades(symbol);
  const [view, setView] = useState<"book" | "trades">("book");
  const asks = [...(book?.levels[1] ?? [])].sort((a, b) => Number(b.px) - Number(a.px)).slice(0, 8);
  const bids = [...(book?.levels[0] ?? [])].sort((a, b) => Number(b.px) - Number(a.px)).slice(0, 8);
  const maxSize = Math.max(
    1,
    ...[...asks, ...bids].map((level) => Number(level.sz)).filter(Number.isFinite)
  );
  const formatPrice = (value: string) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    const decimals = number >= 100 ? 2 : number >= 1 ? 4 : 6;
    return number.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };
  const row = (level: { px: string; sz: string; n: number }, tone: string, fill: string) => (
    <div className="relative grid grid-cols-[1fr_1fr] gap-3 px-3 py-1.5 text-[11px] tabular-nums">
      <span
        aria-hidden
        className={`absolute inset-y-0 right-0 ${fill}`}
        style={{ width: `${Math.min(100, (Number(level.sz) / maxSize) * 100)}%` }}
      />
      <span className={`relative ${tone}`}>{formatPrice(level.px)}</span>
      <span className="relative text-right text-white/70">{level.sz}</span>
    </div>
  );

  const status = loading && !book ? "Connecting" : error && !book ? "Unavailable" : "Live";

  const formatTradeTime = (time: number) =>
    new Date(time).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

  return (
    <div className="flex h-full min-h-[280px] min-w-0 flex-col text-xs sm:min-h-[320px]">
      <div className="flex items-center justify-between border-b border-white/10 px-3 pt-2">
        <div className="flex items-center gap-4 text-[13px] font-semibold">
          <button
            type="button"
            onClick={() => setView("book")}
            className={`border-b-2 pb-2.5 ${view === "book" ? "border-kash text-white" : "border-transparent text-white/35 hover:text-white"}`}
          >
            Order book
          </button>
          <button
            type="button"
            onClick={() => setView("trades")}
            className={`border-b-2 pb-2.5 ${view === "trades" ? "border-kash text-white" : "border-transparent text-white/35 hover:text-white"}`}
          >
            Recent Trades
          </button>
        </div>
        <span
          className={
            status === "Live" ? "text-up pb-2.5 text-[10px]" : "pb-2.5 text-[10px] text-white/35"
          }
        >
          {view === "trades"
            ? tradesError
              ? "Unavailable"
              : tradesLoading
                ? "Connecting"
                : "Live"
            : status}
        </span>
      </div>
      {view === "book" ? (
        <>
          <div className="grid grid-cols-2 gap-3 px-3 py-2 text-[10px] tracking-[0.08em] text-white/35 uppercase">
            <span>Price</span>
            <span className="text-right">Size</span>
          </div>
          <div className="flex-1">
            {asks.map((level) => (
              <div key={`${level.px}-${level.sz}`}>{row(level, "text-down", "bg-down/10")}</div>
            ))}
            <div className="my-2 flex items-center justify-between border-y border-white/10 bg-white/[0.035] px-3 py-2 text-sm font-semibold text-white tabular-nums">
              <span>{price > 0 ? formatUsd(price) : "—"}</span>
              <span className="text-[10px] font-normal text-white/35">Mark</span>
            </div>
            {bids.map((level) => (
              <div key={`${level.px}-${level.sz}`}>{row(level, "text-up", "bg-up/10")}</div>
            ))}
            {!loading && !book ? (
              <div className="px-3 py-5 text-center text-[11px] text-white/40">
                Order book unavailable
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 px-3 py-3 text-[11px] text-white/45">
            <span>
              Funding{" "}
              <b className="font-medium text-white/75">
                {context ? `${(Number(context.fundingRate) * 100).toFixed(4)}%` : "—"}
              </b>
            </span>
            <span className="text-right">
              OI{" "}
              <b className="font-medium text-white/75">
                {context ? formatCompactUsd(Number(context.openInterest)) : "—"}
              </b>
            </span>
          </div>
          <div className="border-t border-white/10 px-3 py-3 text-[11px] text-white/45">
            24h volume{" "}
            <span className="float-right text-white/75">
              {context ? formatCompactUsd(Number(context.dayVolumeUsd)) : "—"}
            </span>
          </div>
        </>
      ) : (
        <div className="flex-1 px-3 py-2">
          <div className="grid grid-cols-3 gap-2 border-b border-white/8 pb-2 text-[10px] tracking-[0.08em] text-white/35 uppercase">
            <span>Price</span>
            <span className="text-right">Size</span>
            <span className="text-right">Time</span>
          </div>
          {trades.length === 0 ? (
            <div className="grid min-h-[260px] place-items-center text-[11px] text-white/40">
              {tradesLoading ? "Waiting for recent trades…" : "Live trade feed unavailable"}
            </div>
          ) : (
            <div>
              {trades.slice(0, 24).map((trade, index) => (
                <div
                  key={`${trade.time}-${trade.tid ?? index}`}
                  className="grid grid-cols-3 gap-2 py-1.5 text-[11px] tabular-nums"
                >
                  <span className={trade.side === "A" ? "text-down" : "text-up"}>
                    {formatPrice(trade.px)}
                  </span>
                  <span className="text-right text-white/70">{trade.sz}</span>
                  <span className="text-right text-white/40">{formatTradeTime(trade.time)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface HyperliquidProPerpsProps {
  /** Deep-links to a specific market on mount, e.g. from /trade/:symbol. */
  initialSymbol?: string;
}

// Full control: searchable market picker, chart, limit/TP/SL entry, leverage,
// positions and orders. See apps/perp's README for the backend side and
// apps/perp/src/signing/README.md for the signing model — every write below
// is signed by the user's own embedded wallet, never this backend.
//
// The screen is laid out by LeverageDesktopLayout (leverage-desktop-layout.tsx),
// which owns the exchange-terminal geometry: market rail, chart, order book,
// and order ticket on wide screens, then a deliberate chart → ticket → book
// reading order on smaller screens. Positions and orders remain full width
// underneath so they never compete with order entry while a trade is being
// composed.
//
// This is now the only perps interface. The simple/pro switch was removed and
// HyperliquidSimplePerps is unreachable, so everything below runs on a phone
// too: under 1080px the layout stacks its columns into one scrolling page.
export function HyperliquidProPerps({ initialSymbol = "" }: HyperliquidProPerpsProps) {
  const t = useTranslations("perps");
  const trading = useHyperliquidTrading();
  const { contexts } = useHyperliquidMarketContexts();
  const [selectedSymbol, setSelectedSymbol] = useState(initialSymbol);
  const { stats: marketStats } = useHyperliquidMarketStats(selectedSymbol || "BTC");
  const [busy, setBusy] = useState(false);
  // The chart's fullscreen state. ChartPanelShell draws the control but owns no
  // overlay on purpose: it reports the state to move to and leaves the screen to
  // decide what fullscreen means. Here it means the panel lifted out of the left
  // column onto a fixed backdrop, with Escape as the way out, the same mechanism
  // HyperliquidChartPanel already uses for its own card.
  const [chartFullscreen, setChartFullscreen] = useState(false);
  // The panel's frame takes a pixel height, so filling the viewport needs a real
  // number rather than a percentage: a TradingView iframe inside a
  // percentage-height box resolves to zero. Measured only while fullscreen.
  const [chartFullscreenHeight, setChartFullscreenHeight] = useState(0);
  // The market picker the fullscreen chart header carries. It is the same
  // HyperliquidAssetPicker the left column shows, on the same `selectedSymbol`
  // state, so a market picked in fullscreen is the desk's market on the way out
  // too. These two exist only to close its menu from the outside: the picker
  // holds its own open/closed flag and exposes no callback for it, so a remount
  // is the way to close it, and the remount clears the search box as well,
  // which is what closing should do. The ref is how the Escape handler finds
  // the menu and the trigger.
  const fullscreenPickerRef = useRef<HTMLDivElement | null>(null);
  const [fullscreenPickerRun, setFullscreenPickerRun] = useState(0);
  const portfolio = usePortfolio();

  // --- order ticket state ------------------------------------------------
  // Everything the ticket shows is controlled from here, because the ticket is
  // presentational and does no arithmetic. These replace the identically named
  // state HyperliquidOrderForm used to hold internally.
  //
  // `collateralUsdc` is the ticket's quantity field. On this venue the number a
  // trader types is COLLATERAL in USDC, not a base-asset size: leverage
  // multiplies it into the position's notional, and the size Hyperliquid's API
  // wants is derived from that notional below. Reading the field as a notional
  // made a 10x trade behave exactly like a 1x one on the entered dollars, which
  // is the defect the collateral semantics exist to prevent.
  const [collateralUsdc, setCollateralUsdc] = useState("");
  const [orderMode, setOrderMode] = useState<SpotOrderMode>("market");
  const [limitPrice, setLimitPrice] = useState("");
  // Held unclamped and clamped at every use. The raw value can exceed the
  // ceiling after switching from a higher-max market, and sending that had the
  // pill reading "10x" while the request said 40.
  const [leverage, setLeverage] = useState(5);
  const [marginMode, setMarginMode] = useState<PerpMarginMode>("cross");
  const [triggersOpen, setTriggersOpen] = useState(false);
  const [takeProfitPrice, setTakeProfitPrice] = useState("");
  const [stopLossPrice, setStopLossPrice] = useState("");
  // The side being signed, or null when nothing is in flight. Drives the
  // ticket's own in-flight lockout.
  const [pendingSide, setPendingSide] = useState<PerpOrderSide | null>(null);
  // The live signing step, streamed by placeOrder's onStatus. The ticket shows
  // it in place of its generic in-flight line.
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  // The finished outcome, success or failure. The ticket deliberately does not
  // take one: by the time an order has resolved there is nothing left for it to
  // block, so the composer says it.
  const [orderStatus, setOrderStatus] = useState<{
    text: string;
    kind: "success" | "error";
  } | null>(null);

  const [fundOpen, setFundOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);

  // Clears itself a few seconds after the action actually finishes, never while
  // one is in flight: that would wipe the live progress text mid-signature.
  useEffect(() => {
    if (!orderStatus || pendingSide !== null) return;
    const timer = setTimeout(() => setOrderStatus(null), 6000);
    return () => clearTimeout(timer);
  }, [orderStatus, pendingSide]);

  useEffect(() => {
    if (!chartFullscreen) return;
    // The fullscreen shell is edge-to-edge now. Reserve only the chart shell's
    // own identity row and its rhythm gap; the shared app topbar/sidebar must
    // not consume any of the chart viewport.
    const measure = () => setChartFullscreenHeight(Math.max(240, window.innerHeight - 48));
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape already meant "leave fullscreen" here, and the market menu on
      // the fullscreen header now wants it too. The menu gets it first: one key
      // closing both at once would drop the user back on the desk they did not
      // ask to return to. The picker keeps its open flag private, so this reads
      // the menu off the DOM rather than holding a second copy that could
      // drift out of step with it. The search field exists only while the menu
      // is open, which makes it the honest signal.
      if (fullscreenPickerRef.current?.querySelector("input") != null) {
        setFullscreenPickerRun((run) => run + 1);
        return;
      }
      setChartFullscreen(false);
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [chartFullscreen]);

  // Closing the menu remounts the picker, which leaves focus on nothing. Put it
  // back where the user opened it from, the way any menu should. The trigger is
  // the picker's first button; the rows are inside the dropdown that has just
  // gone.
  useEffect(() => {
    if (fullscreenPickerRun === 0) return;
    fullscreenPickerRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [fullscreenPickerRun]);

  // A top-up or withdrawal moves the user's main (spot) balance too — refresh
  // it the moment the perps side confirms, instead of leaving it to catch up
  // on its own poll. Only the two chains the money crosses on its way to and
  // from the perps account are re-read: Base and the Arbitrum bridge hop. The perps-side settlement itself (Hyperliquid's own
  // confirmation window, then the on-chain leg back to the main wallet) is
  // real transfer time that can't be sped up; this just removes the extra,
  // avoidable lag on top of it.
  // A top-up or withdrawal moves only balances (llms.txt §10): the perps
  // balance, and the main wallet on the chains the money crosses.
  const handleWalletChanged = () => {
    trading.refreshBalances();
    void portfolio.refetchFresh(PERPS_FUNDING_SCOPE);
  };

  // Default to BTC-USDC before the user has picked anything — assets sort
  // alphabetically from the backend, so falling back to assets[0] directly
  // would land on whatever sorts first (e.g. a native ticker like "0G"),
  // not the market a new user actually expects to see first.
  const asset =
    trading.assets.find((a) => a.symbol === selectedSymbol) ??
    trading.assets.find((a) => a.symbol === "BTC") ??
    trading.assets[0] ??
    null;
  const markPrice = asset ? Number(trading.prices[asset.symbol] ?? 0) : 0;
  const currentPosition = asset
    ? (trading.positions.find((p) => p.assetId === asset.id && p.status === "open") ?? null)
    : null;

  // --- order sizing ------------------------------------------------------
  // Moved across from HyperliquidOrderForm unchanged. This is position maths on
  // a leveraged venue, so it is the same arithmetic in the same order, not a
  // rewrite: collateral times leverage is the notional, the notional over the
  // mark price is the size, and the size is FLOORED to the asset's own
  // precision so the wire size never exceeds what the entered collateral
  // actually covers. The mark price is the divisor on a limit order too, which
  // is what the form did.
  const maxLeverage = asset?.maxLeverage ?? 20;
  const clampedLeverage = Math.max(1, Math.min(leverage, maxLeverage));
  const collateralUsdcNum = Number(collateralUsdc) || 0;
  const notionalUsdc = collateralUsdcNum * clampedLeverage;
  const szDecimals = asset?.szDecimals ?? 4;
  const sizeDecimals = Math.max(0, Math.min(8, szDecimals));
  const sizeScale = 10 ** sizeDecimals;
  const sizeBaseUnits =
    markPrice > 0 ? Math.floor((notionalUsdc / markPrice) * sizeScale) / sizeScale : 0;
  const size = sizeBaseUnits > 0 ? sizeBaseUnits.toFixed(sizeDecimals) : "";
  // Always blocks, unlike the balance check: no retry or auto top-up fixes an
  // order the venue rejects outright for being too small.
  const minNotionalMet = !(notionalUsdc > 0 && notionalUsdc < MIN_ORDER_NOTIONAL_USDC);

  // The free balance exactly as the clearinghouse reports it: the withdraw
  // modal does its arithmetic in base units.
  const withdrawableUsdc = trading.clearinghouse?.withdrawable ?? "0";
  const collateralBalance = trading.clearinghouse
    ? toBaseUnits(trading.clearinghouse.withdrawable, COLLATERAL_DECIMALS)
    : 0n;

  // The entered collateral exceeds the withdrawable HyperCore balance — the same
  // reading that raises the ticket's "may bridge" advisory. The order still
  // places (placeOrder bridges from Arbitrum), so Buy stays live; this only
  // points the eye at Top up, where funding it up front avoids the bridge hop.
  // Gated on an actionable button: no accent on a disabled or busy control.
  const emphasizeTopUp =
    Boolean(trading.walletId) &&
    !busy &&
    spotAmountStatus(collateralUsdc, collateralBalance, COLLATERAL_DECIMALS) === "above-balance";

  // The price the order is expected to fill at, as a plain decimal string for
  // the estimator and as a formatted figure for the summary.
  const entryPriceDecimal = orderMode === "limit" ? limitPrice.trim() : String(markPrice);
  const entryPriceNum = Number(entryPriceDecimal) || 0;

  // --- take profit / stop loss validation --------------------------------
  // A take profit sits above entry on a long and below it on a short; a stop
  // loss the other way round. A crossed pair is a long's bracket on a short,
  // which is the exact configuration that reached Hyperliquid unchecked in the
  // 1 Sept test and had its trigger legs rejected after the entry had already
  // filled. The backend re-validates; catching it here fails before anything is
  // signed.
  //
  // The old form checked one side because it had a side. This ticket picks the
  // direction at the click, so the check runs per side and the verdict goes
  // back through sideBlockedReasons, which is what that prop is for.
  const triggerReasonFor = (side: HlOrderSide): string | null => {
    if (!triggersOpen) return null;
    const reference = orderMode === "limit" ? Number(limitPrice) : markPrice;
    if (!(reference > 0)) return null;
    const tp = Number(takeProfitPrice) || 0;
    const sl = Number(stopLossPrice) || 0;
    const isLong = side === "buy";
    if (tp > 0 && (isLong ? tp <= reference : tp >= reference)) {
      return isLong ? t("tpMustBeAboveEntry") : t("tpMustBeBelowEntry");
    }
    if (sl > 0 && (isLong ? sl >= reference : sl <= reference)) {
      return isLong ? t("slMustBeBelowEntry") : t("slMustBeAboveEntry");
    }
    return null;
  };

  // --- take profit / stop loss projection --------------------------------
  // What the bracket stands to make or cost, so the trader sees the stakes
  // before committing. This ticket has no side control, so the intended
  // direction is inferred from where the brackets sit relative to entry: a take
  // profit above entry (or a stop loss below it) is a long, the reverse a short.
  // Only a leg on the correct side of entry reads as a gain/loss; a crossed one
  // is already flagged by triggerReasonFor and shows nothing here.
  const tpPriceNum = Number(takeProfitPrice) || 0;
  const slPriceNum = Number(stopLossPrice) || 0;
  const bracketSide: HlOrderSide | null = inferBracketSide(entryPriceNum, tpPriceNum, slPriceNum);
  const projectionBase =
    triggersOpen && bracketSide
      ? {
          side: bracketSide,
          entryPrice: entryPriceNum,
          sizeBaseUnits,
          marginUsd: collateralUsdcNum,
        }
      : null;
  const tpProjection = projectionBase
    ? projectTriggerPnl({ ...projectionBase, triggerPrice: tpPriceNum })
    : null;
  const slProjection = projectionBase
    ? projectTriggerPnl({ ...projectionBase, triggerPrice: slPriceNum })
    : null;
  const takeProfitGain = tpProjection && tpProjection.pnlUsd > 0 ? tpProjection : null;
  const stopLossRisk = slProjection && slProjection.pnlUsd < 0 ? slProjection : null;
  // Reward-to-risk as "1 : N", the ratio traders judge a setup by — only when
  // both legs are set and on the right side of entry.
  const rewardToRisk =
    takeProfitGain && stopLossRisk && stopLossRisk.pnlUsd !== 0
      ? Math.abs(takeProfitGain.pnlUsd / stopLossRisk.pnlUsd)
      : null;
  const triggerProjection: PerpTriggerProjectionView | null =
    takeProfitGain || stopLossRisk
      ? {
          takeProfit: takeProfitGain
            ? {
                amount: `+${formatUsd(takeProfitGain.pnlUsd)}`,
                roe: formatSignedPercent(takeProfitGain.roePct),
              }
            : null,
          stopLoss: stopLossRisk
            ? {
                amount: `-${formatUsd(Math.abs(stopLossRisk.pnlUsd))}`,
                roe: formatSignedPercent(stopLossRisk.roePct),
              }
            : null,
          rewardRisk: rewardToRisk ? `1 : ${rewardToRisk.toFixed(2)}` : null,
        }
      : null;

  // --- estimated liquidation, per side -----------------------------------
  // Both sides, never one unlabelled figure: a long and a short liquidate on
  // opposite sides of entry, and this ticket has no direction until the button
  // is pressed. Nothing here computes a level. estimateLiquidationPrice owns
  // the venue's formula in bigint arithmetic and declines rather than guessing;
  // liquidationPrice() in lib/trade/math is NOT it and must never be used (float
  // maths, a missing denominator, and a hardcoded maintenance rate that is wrong
  // for every Hyperliquid market, always in the unsafe direction).
  const maintenanceMarginRate = tierZeroMaintenanceMarginRate(maxLeverage);
  const liquidationMargin: LiquidationMargin =
    marginMode === "isolated"
      ? { mode: "isolated", collateralUsdc: collateralUsdc.trim() || "0" }
      : {
          mode: "cross",
          accountValueUsdc: trading.clearinghouse?.marginSummary.accountValue ?? "0",
          existingMaintenanceMarginUsdc: trading.clearinghouse?.crossMaintenanceMarginUsed ?? "0",
        };
  const liquidationFor = (side: "long" | "short"): LiquidationEstimate => {
    // A market with no usable ceiling has no tier-zero rate, and that side is
    // unavailable rather than falling back to a rate of our own.
    if (maintenanceMarginRate === null) return { status: "unavailable", reason: "missingInput" };
    return estimateLiquidationPrice({
      side,
      entryPrice: entryPriceDecimal,
      notionalUsdc: notionalUsdc > 0 ? String(notionalUsdc) : "0",
      maintenanceMarginRate,
      hasExistingPositionInAsset: currentPosition !== null,
      margin: liquidationMargin,
    });
  };

  const withBusy = async <T,>(fn: () => Promise<T>): Promise<T> => {
    setBusy(true);
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  };

  // `finally`, not a trailing call after `await` — a rejected action (e.g.
  // "already filled or cancelled") still means Hyperliquid's own state moved
  // since we last fetched it. Refetching only on success left a failed
  // cancel/close/edit showing the exact same stale, still-actionable row
  // forever — nothing was actually duplicated, the UI just never learned
  // the order/position had already resolved.
  const handleClosePosition = (position: HlPositionView, siblingOrderIdsToCancel: string[]) =>
    withBusy(async () => {
      try {
        await trading.actions.closePosition(position.id, siblingOrderIdsToCancel);
      } finally {
        trading.refetchAll();
        // The immediate refetch above usually already shows the close (a
        // reduce-only IOC fills almost instantly), but Hyperliquid can lag
        // behind that by a couple of seconds — this keeps polling in the
        // background (not blocking the busy state) so a still-stale
        // position, or a sibling TP/SL still shown as resting after being
        // cancelled, self-corrects within a few seconds instead of sitting
        // there until the next unrelated refetch.
        void trading.waitForPositionsChange((rows) => rows.every((p) => p.id !== position.id));
        if (siblingOrderIdsToCancel.length > 0) {
          void trading.waitForOrdersChange((rows) =>
            rows
              .filter((o) => siblingOrderIdsToCancel.includes(o.id))
              .every((o) => !isRestingOrder(o))
          );
        }
      }
    });

  const handleEditTrigger = (
    position: HlPositionView,
    kind: HlTriggerKind,
    triggerPrice: string,
    existingOrderId: string | undefined
  ) =>
    withBusy(async () => {
      try {
        await trading.actions.updateTriggerOrder(position.id, kind, triggerPrice, existingOrderId);
      } finally {
        // A trigger edit changes orders only (llms.txt §10).
        trading.refetchOrders();
      }
    });

  const handleCancelOrder = (order: HlOrderRow) =>
    withBusy(async () => {
      try {
        await trading.actions.cancelOrder(order.id);
      } finally {
        // A cancel changes orders only (llms.txt §10).
        trading.refetchOrders();
      }
    });

  // --- placing the order -------------------------------------------------
  // The whole sequence moved across from HyperliquidOrderForm unchanged, in the
  // same order and with the same guarantees:
  //
  //   * The chosen leverage and margin mode are PUSHED to the account before
  //     the order, not left in local state. Without that, "isolated 10x" opened
  //     as whatever the Hyperliquid account already had (the 1 Sept test: 20x
  //     cross). A failure here aborts the order rather than opening a position
  //     with unknown risk settings.
  //   * The positions snapshot is taken BEFORE the order, so the background
  //     poll can tell a landed fill from stale data.
  //   * Hyperliquid can accept the entry while rejecting a TP or SL leg of the
  //     batch. The backend reports that honestly and so does this: hiding it
  //     would leave a trader believing they hold a bracket they do not.
  const handlePlaceOrder = (side: HlOrderSide) => {
    if (!asset || !size || !minNotionalMet) return;
    if (orderMode === "limit" && !limitPrice) return;
    if (triggerReasonFor(side) !== null) return;
    setOrderStatus(null);
    setPendingSide(side);
    void withBusy(async () => {
      try {
        setPendingStatus(t("preparingTrade"));
        await trading.actions.updateLeverage(asset.symbol, clampedLeverage, marginMode);
        setPendingStatus(t("placingOrder"));
        const before = JSON.stringify(trading.positions.map((p) => [p.id, p.size]).sort());
        const result = await trading.actions.placeOrder(
          {
            assetSymbol: asset.symbol,
            side,
            size,
            limitPrice: orderMode === "limit" ? limitPrice : undefined,
            takeProfitPrice: triggersOpen ? takeProfitPrice || undefined : undefined,
            stopLossPrice: triggersOpen ? stopLossPrice || undefined : undefined,
          },
          (text) => setPendingStatus(text)
        );
        trading.refetchAll();
        void trading.waitForPositionsChange(
          (rows) => JSON.stringify(rows.map((p) => [p.id, p.size]).sort()) !== before
        );

        const rejectedLegs = [
          result.takeProfitOrder?.status === "rejected" ? t("takeProfit") : null,
          result.stopLossOrder?.status === "rejected" ? t("stopLoss") : null,
        ].filter((leg): leg is string => leg !== null);
        if (rejectedLegs.length > 0) {
          setOrderStatus({
            text: t("triggerLegsRejected", { legs: rejectedLegs.join(", ") }),
            kind: "error",
          });
        } else {
          const pair = hlPairLabel(asset.symbol);
          setOrderStatus({
            text:
              orderMode === "market"
                ? side === "buy"
                  ? t("longOpen", { pair })
                  : t("shortOpen", { pair })
                : t("orderRestsUntilTrigger", { pair }),
            kind: "success",
          });
        }
        setCollateralUsdc("");
        setLimitPrice("");
        setTakeProfitPrice("");
        setStopLossPrice("");
      } catch (error) {
        const details = (error as GatewayApiError)?.details;
        if (isInsufficientMarginDetails(details)) {
          setOrderStatus({
            text: t("stillShortAfterTopUp", {
              have: details.withdrawableUsdc,
              need: details.requiredUsdc,
            }),
            kind: "error",
          });
          return;
        }
        if (isBridgeMinimumDetails(details)) {
          setOrderStatus({
            text: t("belowBridgeMinimum", {
              min: details.minDepositUsdc,
              have: details.arbitrumBalanceUsdc,
            }),
            kind: "error",
          });
          return;
        }
        setOrderStatus({
          text: scrubVenue(friendlyError(error, t("tradeOpenFailed"))),
          kind: "error",
        });
      } finally {
        setPendingSide(null);
        setPendingStatus(null);
      }
    });
  };

  const signedOut = !trading.authenticated;

  // 24h change for the ticket's pair strip, read off the market contexts the
  // market list already has on hand. Display only: no extra request, and no
  // query option touched.
  const assetContext = asset ? (contexts.find((c) => c.symbol === asset.symbol) ?? null) : null;
  const changePct =
    assetContext && Number(assetContext.prevDayPrice) > 0
      ? ((Number(assetContext.markPrice) - Number(assetContext.prevDayPrice)) /
          Number(assetContext.prevDayPrice)) *
        100
      : null;
  // One formatting of the 24h change, read by the ticket's pair strip and, in
  // fullscreen only, by the chart header.
  const changeLabel =
    changePct != null ? `${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%` : null;
  const changeDirection: "up" | "down" | null =
    changePct == null ? null : changePct >= 0 ? "up" : "down";

  const marketsPending = trading.assetsLoading && trading.assets.length === 0;

  const buyLiquidation = liquidationFor("long");
  const sellLiquidation = liquidationFor("short");
  // The estimator hands back a plain decimal string. Turning it into currency
  // is the display edge and nothing downstream does arithmetic on it.
  const liquidationDisplay = (estimate: LiquidationEstimate): string | null =>
    estimate.status === "ok" ? formatUsd(Number(estimate.price)) : null;
  // The two reasons a trader meets in normal use get a sentence of their own, so
  // an empty row reads as deliberate rather than broken. Everything else falls
  // through to the ticket's generic line.
  const liquidationReason =
    buyLiquidation.status === "unavailable"
      ? buyLiquidation.reason
      : sellLiquidation.status === "unavailable"
        ? sellLiquidation.reason
        : null;
  const liquidationNote =
    liquidationReason === "existingPosition" && asset
      ? t.has("liquidationExistingPosition")
        ? t("liquidationExistingPosition", { symbol: asset.symbol })
        : t("liquidationUnavailableHint")
      : liquidationReason === "unreachable"
        ? t.has("liquidationUnreachable")
          ? t("liquidationUnreachable")
          : t("liquidationUnavailableHint")
        : null;

  // What stops BOTH sides. The quantity, the price and the venue's minimum are
  // the ticket's own gates; these are the ones only the desk can see. Order
  // matters: the most specific thing that is wrong is the most useful to say.
  const walletReady = !trading.assetsLoading && trading.walletId != null;
  const ticketBlockedReason = !asset
    ? t("pickMarket")
    : !walletReady
      ? t("noWalletConnected")
      : markPrice <= 0
        ? t("marketUnavailable")
        : busy && pendingSide === null
          ? t("working")
          : null;

  // ChartPanelShell only draws its fullscreen control when it is handed an
  // expand label, so the affordance stays hidden until the perps catalog
  // carries these two keys. They are not in messages/*.json yet and this file
  // must not invent English for them: `has` is what keeps a missing key from
  // rendering as the key name.
  const expandChartLabel = t.has("expandChart") ? t("expandChart") : undefined;
  const exitChartFullscreenLabel = t.has("exitChartFullscreen")
    ? t("exitChartFullscreen")
    : undefined;

  return (
    // This whole desk is position data.
    <div data-sensitive="position">
      <LeverageDesktopLayout
        hyperliquidLayout
        // The design's ticket is a fixed 924px. Held as a floor rather than a
        // fixed height, because the order form grows with margin mode, TP/SL
        // and error text, and the ticket clips its overflow: a taller form
        // inside a fixed 924px box would cut off the submit button. The
        // min-[1080px] gate the layout puts on that height is untouched.
        // NO marketListClassName. This used to restate the layout's 682px
        // market-column height, because Tailwind was dropping the class in
        // leverage-desktop-layout.tsx where it sat against a `${...}`
        // interpolation. That file now spaces the class off the interpolation
        // and sizes the list panel as flex-1 inside a column the chart shares,
        // so a fixed height here would fight it and put the two columns at
        // different depths.
        //
        // SLOT LEFT EMPTY: search. Market search belongs to the pair picker above
        // the chart, matching Spot's dropdown instead of taking a permanent rail.
        // Market selection lives in the pair trigger above the chart, like
        // Spot. Keeping the old always-open rail here made the terminal lose
        // 220px before the chart even started.
        marketList={null}
        marketListFallback={null}
        orderBook={
          <PerpsOrderBook symbol={asset?.symbol ?? ""} price={markPrice} context={assetContext} />
        }
        mobileMarketHeader={
          <div className="px-0 py-0">
            <HyperliquidAssetPicker
              compact
              showSearch
              searchClassName="w-[min(100%,460px)]"
              pairClassName="max-w-[1600px]"
              assets={trading.assets}
              prices={trading.prices}
              contexts={contexts}
              selected={asset?.symbol ?? ""}
              onSelect={setSelectedSymbol}
              loading={trading.assetsLoading}
              trailing={
                <div className="ml-auto grid w-full grid-cols-3 gap-3 border-t border-white/8 pt-3 sm:w-auto sm:min-w-[470px] sm:grid-cols-[1.35fr_1fr_1fr_1fr_auto] sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
                  <div className="text-right">
                    <div className="text-[10px] tracking-[0.12em] text-white/40 uppercase">
                      Price
                    </div>
                    <div className="tnum mt-1 text-[16px] font-semibold text-white sm:text-[20px]">
                      {markPrice > 0 ? formatUsd(markPrice) : "—"}
                    </div>
                    <div
                      className={`tnum text-[12px] font-semibold ${
                        changeDirection === "up"
                          ? "text-up"
                          : changeDirection === "down"
                            ? "text-down"
                            : "text-white/45"
                      }`}
                    >
                      {changeLabel ?? "—"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] tracking-[0.12em] text-white/40 uppercase">
                      24h high
                    </div>
                    <div className="tnum mt-1 text-[13px] font-medium text-white/80 sm:text-[15px]">
                      {marketStats.high24h != null ? formatUsd(marketStats.high24h) : "—"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] tracking-[0.12em] text-white/40 uppercase">
                      24h low
                    </div>
                    <div className="tnum mt-1 text-[13px] font-medium text-white/80 sm:text-[15px]">
                      {marketStats.low24h != null ? formatUsd(marketStats.low24h) : "—"}
                    </div>
                  </div>
                  <div className="col-span-3 flex items-center justify-between border-t border-white/8 pt-2 text-right sm:col-span-1 sm:block sm:border-t-0 sm:pt-0">
                    <div className="text-[10px] tracking-[0.12em] text-white/40 uppercase">
                      24h volume
                    </div>
                    <div className="tnum mt-1 text-[13px] font-medium text-white/75">
                      {assetContext ? formatCompactUsd(Number(assetContext.dayVolumeUsd)) : "—"}
                    </div>
                  </div>
                </div>
              }
            />
          </div>
        }
        // SLOT LEFT EMPTY: ticketHeader. The design puts a market-select
        // trigger and its 24h change here. HyperliquidMarketHeader is a
        // six-stat strip that cannot fit the 470px ticket, and the compact
        // asset picker's dropdown would be clipped by the ticket's own
        // overflow. The market identity and mark price are carried by the
        // pair picker above the chart, which is the only copy of
        // them in the panel: the chart panel used to repeat all three and the
        // user asked for that repeat to go. Fullscreen is the exception, and it
        // is handled on the chart slot below. The pair pill PerpOrderTicket
        // brings is what fills this gap when that ticket is adopted.
        //
        // SLOT LEFT EMPTY: modeSwitch. There is no longer a simple/pro switch
        // anywhere in perps. PerpModeSwitch is orphaned (perp-mode.tsx).
        //
        // The toggle and the chart are two slots, and the layout puts both in
        // the chart column under the pair picker. Closing the chart also drops
        // fullscreen: the control that would bring the user back out of it
        // lives in the chart's own header.
        chartToggle={null}
        chartOpen={true}
        chart={
          <ChartPanelShell
            // Fullscreen lifts the panel out of the column onto a fixed
            // backdrop. The element is not swapped out, only re-styled, so the
            // TradingView iframe is not torn down and rebuilt on every toggle.
            // Dashboard chrome uses z-60/z-110, so z-50 left the supposedly
            // fullscreen chart underneath the topbar and sidebar. This is a
            // true app-level overlay: edge-to-edge, clipped, and above every
            // shared navigation layer.
            className={
              chartFullscreen ? "fixed inset-0 z-[9999] overflow-hidden bg-black p-0" : undefined
            }
            height={
              chartFullscreen && chartFullscreenHeight > 0 ? chartFullscreenHeight : undefined
            }
            fullscreen={chartFullscreen}
            onFullscreenChange={setChartFullscreen}
            fullscreenControlPlacement="frame"
            labels={{
              loading: t("chartLoading"),
              empty: t("chartEmpty"),
              error: t("chartError"),
              expand: expandChartLabel,
              exitFullscreen: exitChartFullscreenLabel,
            }}
            // The market identity is a fullscreen-only thing. In the panel the market
            // list itself sits directly above the chart, so repeating the pair, the
            // change and the mark price in the chart header was the duplicate the user
            // asked to remove, and the shell raises its header row on the fullscreen
            // control alone, so leaving these out there costs no affordance. Fullscreen
            // lifts the panel onto a backdrop that list is not on, which leaves the
            // chart with no identity at all unless it carries its own. Hence the gate
            // rather than either extreme.
            //
            // The picker itself only comes onto the overlay in fullscreen too: the
            // panel's market list is already the picker, and a second search box in
            // the chart header would read as a control that filters the chart, not the
            // market.
            marketPicker={
              chartFullscreen ? (
                <div
                  ref={fullscreenPickerRef}
                  className="flex h-9 min-w-0 items-center rounded-lg border border-white/10 bg-white/[0.035] px-2"
                >
                  <HyperliquidAssetPicker
                    key={fullscreenPickerRun}
                    compact
                    assets={trading.assets}
                    prices={trading.prices}
                    contexts={contexts}
                    selected={asset?.symbol ?? ""}
                    onSelect={setSelectedSymbol}
                    loading={trading.assetsLoading}
                  />
                </div>
              ) : undefined
            }
            price={chartFullscreen && markPrice > 0 ? formatUsd(markPrice) : undefined}
            change={chartFullscreen ? (changeLabel ?? undefined) : undefined}
            changeDirection={chartFullscreen ? (changeDirection ?? undefined) : undefined}
            state={asset ? "ready" : marketsPending ? "loading" : "empty"}
          >
            {asset ? (
              <TradingViewChart
                symbol={tradingViewSymbolForAsset(asset.symbol, asset.category)}
                height="100%"
              />
            ) : null}
          </ChartPanelShell>
        }
        // The 2.0 desktop ticket, in place of HyperliquidOrderForm. It covers
        // the orderSummary and directionActions slots itself, which is why both
        // stay empty below.
        //
        // The number in its quantity field is COLLATERAL in USDC, drawn from the
        // HyperCore margin balance, exactly as the form it replaces read its own
        // amount. Everything derived from it (notional, wire size, the minimum
        // check, the liquidation estimate) is computed above from that reading.
        //
        // Top up and Withdraw are built here and handed to the ticket through
        // its `accountActions` slot, which draws them as its first row. They
        // move USDC in and out of the leverage account and are not order entry,
        // so the ticket still knows nothing about them — it is given a finished
        // node and a place to put it.
        orderEntry={
          signedOut ? null : (
            <div className="flex w-full flex-col gap-3">
              <PerpOrderTicket
                accountActions={
                  /* Funding the account, at the top of the ticket, where the
                   maintainer asked for it. It used to sit under the ticket
                   behind a top border; at the top that border would divide it
                   from nothing, so it is gone and the ticket's own gap-2 is
                   the separation.

                   Still PerpOrderTicket's ActionButton geometry — the same
                   h-12, rounded-3xl, border-2, gap-2 and 16px semibold as the
                   Long/Short pair — so the two rows read as one family top and
                   bottom. Still NOT bg-buy or bg-sell: those two tokens mean
                   "this places an order", and these move collateral. A green
                   button that is not Long, on a leveraged desk, is a misfire
                   waiting to happen. */
                  <div className="flex w-full items-start gap-2">
                    <button
                      type="button"
                      onClick={() => setFundOpen(true)}
                      disabled={!trading.walletId || busy}
                      // When the entered collateral outruns the HyperCore balance the
                      // button takes the same kash accent as the ticket's "may bridge"
                      // advisory, so the note and the way to clear it read as one
                      // thing. The order still places either way; this only makes
                      // funding up front the obvious move.
                      className={`bg-surface-strong flex h-12 min-w-0 flex-1 shrink-0 cursor-pointer items-center justify-center rounded-3xl border-2 font-[family-name:var(--font-sportsbook)] text-[16px] font-semibold transition-all hover:bg-white/16 disabled:cursor-not-allowed disabled:opacity-45 ${
                        emphasizeTopUp
                          ? "border-kash text-kash shadow-[0_0_0_3px_rgba(255,214,47,0.18)]"
                          : "border-hairline text-white"
                      }`}
                    >
                      {trading.walletId ? t("topUp") : t("topUpPreparing")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWithdrawOpen(true)}
                      disabled={!trading.walletId || busy || collateralBalance <= 0n}
                      className="border-hairline hover:bg-surface flex h-12 min-w-0 flex-1 shrink-0 cursor-pointer items-center justify-center rounded-3xl border-2 bg-transparent font-[family-name:var(--font-sportsbook)] text-[16px] font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {t("withdraw")}
                    </button>
                  </div>
                }
                pair={asset ? hlPairLabel(asset.symbol) : ""}
                change24h={changeLabel ?? "\u2014"}
                changeDirection={changeDirection ?? "flat"}
                mode={orderMode}
                onModeChange={(next) => {
                  setOrderMode(next);
                  // Same as the form's own kind switch: leaving a stale limit
                  // price behind would send it with the next market order.
                  if (next === "market") setLimitPrice("");
                }}
                // Read-only mark price on a market order, an editable field on a
                // limit one. Supplying the handler is what turns the row into a
                // field, so it is supplied only for limit.
                price={
                  orderMode === "limit" ? limitPrice : markPrice > 0 ? formatUsd(markPrice) : ""
                }
                onPriceChange={orderMode === "limit" ? setLimitPrice : undefined}
                quoteSymbol={COLLATERAL_SYMBOL}
                priceLoading={marketsPending}
                quantity={collateralUsdc}
                onQuantityChange={setCollateralUsdc}
                quantityAsset={{
                  balance: collateralBalance,
                  decimals: COLLATERAL_DECIMALS,
                  symbol: COLLATERAL_SYMBOL,
                }}
                // Warn, never block. placeOrder detects a short HyperCore
                // balance, bridges from Arbitrum and retries, so an amount over
                // the withdrawable figure is routinely placeable and a hard gate
                // would take that path away. The only balance this desk can name
                // excludes those bridgeable funds.
                overBalancePolicy="warn"
                leverage={clampedLeverage}
                onLeverageChange={setLeverage}
                maxLeverage={maxLeverage}
                marginMode={marginMode}
                onMarginModeChange={setMarginMode}
                triggers={{
                  open: triggersOpen,
                  onOpenChange: setTriggersOpen,
                  takeProfit: { value: takeProfitPrice, onChange: setTakeProfitPrice },
                  stopLoss: { value: stopLossPrice, onChange: setStopLossPrice },
                  projection: triggerProjection,
                }}
                summary={{
                  orderValue: notionalUsdc > 0 ? formatUsd(notionalUsdc) : "\u2014",
                  entryPrice: entryPriceNum > 0 ? formatUsd(entryPriceNum) : "\u2014",
                  liquidation: {
                    buy: liquidationDisplay(buyLiquidation),
                    sell: liquidationDisplay(sellLiquidation),
                    unavailableNote: liquidationNote,
                  },
                  openingFee: notionalUsdc > 0 ? formatUsd(openFee(notionalUsdc)) : "\u2014",
                }}
                minNotional={{
                  met: minNotionalMet,
                  label: formatUsd(MIN_ORDER_NOTIONAL_USDC),
                }}
                onBuy={() => handlePlaceOrder("buy")}
                onSell={() => handlePlaceOrder("sell")}
                pending={pendingSide}
                pendingStatus={pendingStatus}
                blockedReason={ticketBlockedReason}
                // A crossed bracket stops one direction, not both: the same
                // take profit that is wrong for a long is right for a short.
                sideBlockedReasons={{
                  buy: triggerReasonFor("buy"),
                  sell: triggerReasonFor("sell"),
                }}
              />

              {orderStatus ? (
                <p
                  role="status"
                  aria-live="polite"
                  className={`text-center text-[13px] font-normal ${
                    orderStatus.kind === "error" ? "text-down" : "text-up"
                  }`}
                >
                  {orderStatus.text}
                </p>
              ) : null}

              <HyperliquidFundModal
                open={fundOpen}
                onClose={() => setFundOpen(false)}
                walletId={trading.walletId}
                onDeposit={(amountUsdc, onStage) =>
                  withBusy(() => trading.actions.depositToPerps(amountUsdc, onStage))
                }
                onFunded={handleWalletChanged}
              />
              <HyperliquidWithdrawModal
                open={withdrawOpen}
                onClose={() => setWithdrawOpen(false)}
                walletId={trading.walletId}
                availableUsdc={withdrawableUsdc}
                onWithdraw={(total, onStatus) =>
                  withBusy(() => trading.actions.withdraw(total, onStatus))
                }
                onWithdrawn={handleWalletChanged}
              />
            </div>
          )
        }
        ticketFallback={
          <div className="grid place-items-center gap-4 px-6 py-10 text-center">
            <p className="text-sm font-normal text-white/55">{t("signInToTrade")}</p>
            <SignInButton variant="trade" />
          </div>
        }
        // SLOTS LEFT EMPTY: orderSummary and directionActions. PerpOrderTicket
        // is one component covering order entry, the summary and the Buy/Sell
        // pair, so it fills orderEntry alone and these two stay empty.
        //
        // Positions and orders, full width below both columns.
        ledger={
          signedOut ? null : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <HyperliquidPositionsList
                positions={trading.positions}
                orders={trading.orders}
                loading={trading.positionsLoading}
                busy={busy}
                walletId={trading.walletId}
                onClosePosition={handleClosePosition}
                onEditTrigger={handleEditTrigger}
              />
              <HyperliquidOrdersList
                orders={trading.orders}
                loading={trading.ordersLoading}
                busy={busy}
                onCancel={handleCancelOrder}
              />
            </div>
          )
        }
      />
    </div>
  );
}
