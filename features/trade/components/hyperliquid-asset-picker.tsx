"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AssetIcon } from "@/components/ui/asset-icon";
import { SearchIcon } from "@/components/ui/icons";
import { FlashPrice } from "@/features/trade/components/flash-price";
import { formatCompactUsd, formatUsd } from "@/lib/trade/math";
import { tokenBg } from "@/lib/trade/assets";
import {
  hlPairLabel,
  type HlAsset,
  type HlMarketContext,
} from "@/features/trade/lib/hyperliquid-types";

interface HyperliquidAssetPickerProps {
  assets: HlAsset[];
  prices: Record<string, string>;
  contexts: HlMarketContext[];
  selected: string;
  onSelect: (symbol: string) => void;
  loading: boolean;
  /** Renders as a bare trigger (no card chrome, no trailing price) so it can
   *  sit inline inside HyperliquidMarketHeader's own stats row instead of
   *  as its own standalone card above the chart. */
  compact?: boolean;
  /** Real measured width of the chart column (compact mode only) — the
   *  dropdown matches it instead of a fixed guessed width. */
  dropdownWidth?: number;
  /** Adds Spot-style persistent search above the pair card. */
  showSearch?: boolean;
  /** Optional live price/change content rendered inside the pair card. */
  trailing?: ReactNode;
  /** Constrains the persistent search field without constraining the pair card. */
  searchClassName?: string;
  /** Constrains the market card while keeping the search field independent. */
  pairClassName?: string;
}

interface MarketRow {
  asset: HlAsset;
  price: number;
  changePct: number | null;
  fundingPct: number | null;
  volumeUsd: number | null;
  openInterestUsd: number | null;
}

// Fixed display order — native crypto first (the original, always-present
// market), then HIP-3 categories roughly by how common they are, "other"
// last as the catch-all. A category only gets a tab when at least one
// synced asset actually has it, so this list quietly does nothing until
// HIP-3 dexs are configured (PERPS_HIP3_DEXS).
const CATEGORY_LABELS: Record<string, string> = {
  crypto: "Crypto",
  // TEMPORARY ROLLOUT GATE — HIP-3 categories are hidden until verified for
  // release. Re-enable each label here together with its entry in
  // RELEASED_CATEGORIES (use-hyperliquid-markets.ts), which is the actual
  // gate; these labels only control which tabs can render.
  // equities: "Equities",
  // forex: "Forex",
  // commodities: "Commodities",
  // indices: "Indices",
  // other: "Other",
};
const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS);

// Header-as-trigger with a searchable market list underneath — the list
// itself is the same Market/Last Price/24h Change/Funding/Volume/Open
// Interest table Hyperliquid's own pro UI shows, sourced from
// use-hyperliquid-market-contexts.ts (one metaAndAssetCtxs call for every
// asset). Sorted by volume, matching Hyperliquid's own default.
export function HyperliquidAssetPicker({
  assets,
  prices,
  contexts,
  selected,
  onSelect,
  loading,
  compact = false,
  dropdownWidth,
  showSearch = false,
  trailing,
  searchClassName,
  pairClassName,
}: HyperliquidAssetPickerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("all");

  const availableCategories = useMemo(() => {
    const present = new Set(assets.map((a) => a.category ?? "other"));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, [assets]);

  const contextBySymbol = useMemo(() => {
    const map = new Map<string, HlMarketContext>();
    for (const ctx of contexts) map.set(ctx.symbol, ctx);
    return map;
  }, [contexts]);

  const asset = assets.find((a) => a.symbol === selected) ?? assets[0] ?? null;
  const mark = asset ? Number(prices[asset.symbol] ?? 0) : 0;

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setOpen(false);
      setSearch("");
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      setSearch("");
    };
    const closeOnWindowBlur = () => {
      setOpen(false);
      setSearch("");
    };
    document.addEventListener("pointerdown", closeOnOutsidePress, true);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("blur", closeOnWindowBlur);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress, true);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("blur", closeOnWindowBlur);
    };
  }, [open]);

  const rows = useMemo(() => {
    const built: MarketRow[] = assets.map((a) => {
      const ctx = contextBySymbol.get(a.symbol);
      const price = ctx ? Number(ctx.markPrice) : Number(prices[a.symbol] ?? 0);
      const changePct =
        ctx && Number(ctx.prevDayPrice) > 0
          ? ((Number(ctx.markPrice) - Number(ctx.prevDayPrice)) / Number(ctx.prevDayPrice)) * 100
          : null;
      return {
        asset: a,
        price,
        changePct,
        fundingPct: ctx ? Number(ctx.fundingRate) * 100 : null,
        volumeUsd: ctx ? Number(ctx.dayVolumeUsd) : null,
        openInterestUsd: ctx && price > 0 ? Number(ctx.openInterest) * price : null,
      };
    });
    const byCategory =
      category === "all" ? built : built.filter((r) => (r.asset.category ?? "other") === category);
    const q = search.trim().toLowerCase();
    const filtered = q
      ? byCategory.filter((r) => r.asset.symbol.toLowerCase().includes(q))
      : byCategory;
    return filtered.sort((a, b) => (b.volumeUsd ?? 0) - (a.volumeUsd ?? 0));
  }, [assets, contextBySymbol, prices, search, category]);

  const pick = (symbol: string) => {
    onSelect(symbol);
    setOpen(false);
    setSearch("");
  };

  return (
    <div
      ref={rootRef}
      className={
        showSearch ? "relative w-full" : compact ? "relative" : "ws-card relative p-4 sm:p-5"
      }
    >
      {showSearch ? (
        <div
          className={`flex h-12 items-center gap-2 rounded-full border border-white/15 bg-white/[0.035] px-4 text-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ${searchClassName ?? "w-full"}`}
        >
          <SearchIcon size={18} />
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder="Search markets"
            aria-label="Search markets"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-white/45"
          />
        </div>
      ) : null}

      <div
        className={`flex w-full flex-wrap items-center gap-3 ${pairClassName ?? ""} ${
          showSearch ? "mt-3 rounded-2xl border border-white/12 bg-white/[0.025] px-4 py-3.5" : ""
        }`}
      >
        <AssetIcon
          sym={asset?.symbol ?? "?"}
          bg={tokenBg(asset?.symbol ?? "?")}
          size={compact && showSearch ? 36 : compact ? 28 : 34}
          fallback="gradient"
        />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={assets.length === 0}
          // This button owns a dropdown, so it has to say so. Without these a
          // screen reader announces it as a plain button and gives no hint that
          // anything opened. It matters more now that the same trigger is the
          // only way to change market from the fullscreen chart.
          aria-haspopup="listbox"
          aria-expanded={open}
          className="flex min-w-0 cursor-pointer items-center gap-2 text-left disabled:cursor-default"
        >
          {compact ? (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-sans text-[15px] font-semibold whitespace-nowrap sm:text-[17px]">
                {asset ? hlPairLabel(asset.symbol) : loading ? "Loading…" : "No markets"}
                {assets.length > 0 ? (
                  <span aria-hidden className="text-white/40">
                    ▾
                  </span>
                ) : null}
              </div>
              {showSearch ? (
                <div className="mt-0.5 text-[11px] text-white/45 sm:text-xs">
                  Perpetual market{asset ? ` · ${asset.maxLeverage}x max leverage` : ""}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-sans text-[14px] font-semibold sm:text-[16px]">
                {asset ? hlPairLabel(asset.symbol) : loading ? "Loading markets…" : "No markets"}
                {assets.length > 0 ? (
                  <span aria-hidden className="text-white/40">
                    ▾
                  </span>
                ) : null}
              </div>
              <div className="truncate text-[11px] font-normal text-white/50 sm:text-xs">
                {asset ? `${asset.maxLeverage}x max leverage` : "—"}
              </div>
            </div>
          )}
        </button>
        {trailing ??
          (!compact ? (
            <div className="ml-auto text-right">
              <FlashPrice value={mark} className="ws-display tnum block text-[16px] sm:text-[19px]">
                {mark > 0 ? formatUsd(mark) : "—"}
              </FlashPrice>
            </div>
          ) : null)}
      </div>

      {open ? (
        <div
          style={compact && dropdownWidth ? { width: dropdownWidth } : undefined}
          className={`bg-panel absolute top-full z-20 mt-2 overflow-hidden rounded-2xl border border-white/12 shadow-[0_28px_70px_-24px_rgba(0,0,0,0.9)] ${
            compact
              ? `left-0 max-w-[calc(100vw-24px)] ${dropdownWidth ? "" : "w-[min(600px,calc(100vw-24px))]"}`
              : "inset-x-4"
          }`}
        >
          {!showSearch ? (
            <div className="flex items-center gap-2 border-b border-white/8 px-3.5 py-2.5">
              <SearchIcon />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search markets"
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-[13.5px] font-normal text-white outline-none"
              />
            </div>
          ) : null}
          {availableCategories.length > 1 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/8 px-3.5 py-2">
              <button
                onClick={() => setCategory("all")}
                className={`shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                  category === "all"
                    ? "bg-white/14 text-white"
                    : "text-white/50 hover:text-white/80"
                }`}
              >
                All
              </button>
              {availableCategories.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    category === c ? "bg-white/14 text-white" : "text-white/50 hover:text-white/80"
                  }`}
                >
                  {CATEGORY_LABELS[c] ?? c}
                </button>
              ))}
            </div>
          ) : null}
          <div className="min-w-0 overflow-x-hidden">
            <div className="min-w-0 sm:min-w-[560px]">
              <div className="grid grid-cols-[minmax(0,1.4fr)_auto_auto] gap-2 px-3.5 py-2 text-[10.5px] font-normal text-white/40 sm:grid-cols-[1.6fr_1fr_1fr_0.9fr_1fr_1fr]">
                <span>Market</span>
                <span className="text-right">Last Price</span>
                <span className="text-right">24h Change</span>
                <span className="hidden text-right sm:block">Funding</span>
                <span className="hidden text-right sm:block">Volume</span>
                <span className="hidden text-right sm:block">Open Interest</span>
              </div>
              <div className="max-h-[320px] overflow-y-auto">
                {rows.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[13px] font-normal text-white/40">
                    No matches
                  </div>
                ) : (
                  rows.slice(0, 100).map((row) => (
                    <button
                      key={row.asset.id}
                      onClick={() => pick(row.asset.symbol)}
                      className="grid w-full cursor-pointer grid-cols-[minmax(0,1.4fr)_auto_auto] items-center gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-white/6 sm:grid-cols-[1.6fr_1fr_1fr_0.9fr_1fr_1fr]"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <AssetIcon
                          sym={row.asset.symbol}
                          bg={tokenBg(row.asset.symbol)}
                          size={22}
                          fallback="gradient"
                        />
                        <span className="truncate font-sans text-[13px] font-medium">
                          {hlPairLabel(row.asset.symbol)}
                        </span>
                      </span>
                      <span className="tnum text-right text-[12.5px]">
                        {row.price > 0 ? formatUsd(row.price) : "—"}
                      </span>
                      <span
                        className={`tnum text-right text-[12.5px] ${
                          row.changePct == null
                            ? "text-white/40"
                            : row.changePct >= 0
                              ? "text-up"
                              : "text-down"
                        }`}
                      >
                        {row.changePct != null
                          ? `${row.changePct >= 0 ? "+" : ""}${row.changePct.toFixed(2)}%`
                          : "—"}
                      </span>
                      <span
                        className={`tnum hidden text-right text-[12px] sm:block ${
                          row.fundingPct == null
                            ? "text-white/40"
                            : row.fundingPct >= 0
                              ? "text-up"
                              : "text-down"
                        }`}
                      >
                        {row.fundingPct != null ? `${row.fundingPct.toFixed(4)}%` : "—"}
                      </span>
                      <span className="tnum hidden text-right text-[12.5px] text-white/70 sm:block">
                        {row.volumeUsd != null ? formatCompactUsd(row.volumeUsd) : "—"}
                      </span>
                      <span className="tnum hidden text-right text-[12.5px] text-white/70 sm:block">
                        {row.openInterestUsd != null ? formatCompactUsd(row.openInterestUsd) : "—"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
