"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AssetIcon } from "@/components/ui/asset-icon";
import { SearchIcon } from "@/components/ui/icons";
import { formatUsd } from "@/lib/trade/math";
import { tokenBg } from "@/lib/trade/assets";
import { FlashPrice } from "@/features/trade/components/flash-price";
import type { HlAsset, HlMarketContext } from "@/features/trade/lib/hyperliquid-types";

interface HyperliquidMarketListProps {
  assets: HlAsset[];
  prices: Record<string, string>;
  contexts: HlMarketContext[];
  selected: string;
  onSelect: (symbol: string) => void;
  loading: boolean;
}

interface MarketRow {
  asset: HlAsset;
  price: number;
  changePct: number | null;
  fundingPct: number | null;
  volumeUsd: number | null;
  openInterestUsd: number | null;
}

// The terminal's market rail: one always-open, searchable column rather than a
// trigger with a dropdown behind it, which is the shape the exchange this desk
// copies carries. Every figure is already on hand — the desk polls
// metaAndAssetCtxs for the whole universe — so this component fetches nothing
// and holds no market state of its own.
//
// Volume order is the venue's own default, so the markets a trader actually
// trades are the ones at the top of the list.
export function HyperliquidMarketList({
  assets,
  prices,
  contexts,
  selected,
  onSelect,
  loading,
}: HyperliquidMarketListProps) {
  const t = useTranslations("perps");
  const [search, setSearch] = useState("");

  const contextBySymbol = useMemo(() => {
    const map = new Map<string, HlMarketContext>();
    for (const ctx of contexts) map.set(ctx.symbol, ctx);
    return map;
  }, [contexts]);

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
    const q = search.trim().toLowerCase();
    const filtered = q ? built.filter((r) => r.asset.symbol.toLowerCase().includes(q)) : built;
    return filtered.sort((a, b) => (b.volumeUsd ?? 0) - (a.volumeUsd ?? 0));
  }, [assets, contextBySymbol, prices, search]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-rule flex shrink-0 items-center gap-2 border-b px-3 py-2.5">
        <SearchIcon size={14} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("searchMarkets")}
          aria-label={t("searchMarkets")}
          className="min-w-0 flex-1 bg-transparent font-sans text-[12.5px] font-normal text-white outline-none"
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {loading && rows.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12.5px] font-normal text-white/45">
            {t("loadingMarkets")}
          </p>
        ) : null}

        {rows.map((row) => {
          const isSelected = row.asset.symbol === selected;
          return (
            <button
              key={row.asset.id}
              type="button"
              onClick={() => onSelect(row.asset.symbol)}
              aria-pressed={isSelected}
              className={`border-rule grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b px-3 py-2 text-left transition-colors ${
                isSelected ? "bg-white/6" : "hover:bg-white/4"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <AssetIcon
                  sym={row.asset.symbol}
                  bg={tokenBg(row.asset.symbol)}
                  size={20}
                  fallback="gradient"
                />
                <span className="min-w-0 truncate font-sans text-[12.5px] font-medium text-white">
                  {row.asset.symbol}
                </span>
              </span>
              <span className="flex shrink-0 items-baseline gap-2">
                <FlashPrice value={row.price} className="tnum text-[12px] font-medium text-white">
                  {row.price > 0 ? formatUsd(row.price) : "—"}
                </FlashPrice>
                <span
                  className={`tnum w-[52px] text-right text-[11.5px] ${
                    row.changePct == null
                      ? "text-white/40"
                      : row.changePct >= 0
                        ? "text-up"
                        : "text-down"
                  }`}
                >
                  {row.changePct == null
                    ? "—"
                    : `${row.changePct >= 0 ? "+" : ""}${row.changePct.toFixed(2)}%`}
                </span>
              </span>
            </button>
          );
        })}

        {!loading && rows.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12.5px] font-normal text-white/45">
            {t("noMarketsMatch")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
