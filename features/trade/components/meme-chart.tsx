"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useCoingeckoId } from "@/hooks/use-coingecko-id";
import type { MemeToken } from "@/lib/meme/types";
import { chainSlug } from "@/lib/meme/chain";
import { memeChartSource } from "@/lib/meme/chart-source";
import { chartUp } from "@/lib/meme/format";

const AssetChart = dynamic(() => import("@/components/ui/asset-chart").then((m) => m.AssetChart), {
  ssr: false,
});

interface MemeChartProps {
  token: MemeToken;
  height: number;
}

/** Shared, provider-neutral chart surface for every meme view. */
export function MemeChart({ token, height }: MemeChartProps) {
  const t = useTranslations("meme");
  const { id, loading } = useCoingeckoId(chainSlug(token.chainId), token.address);
  const source = memeChartSource(token, id);

  if (source) {
    return (
      <AssetChart
        coingeckoId={source.kind === "coingecko" ? source.id : null}
        source={source}
        allowCandles
        defaultType="candles"
        height={height}
        up={chartUp(token.priceChange24hPercent)}
      />
    );
  }

  return (
    <div
      style={{ height }}
      className="grid place-items-center text-center text-[13px] text-white/45"
    >
      {loading ? t("loading") : t("noChart")}
    </div>
  );
}
