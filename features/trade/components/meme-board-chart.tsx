"use client";

import { type MemeToken } from "@/lib/meme/api";
import { MemeChart } from "@/features/trade/components/meme-chart";

// The chart's drawing area on a phone. The design gives the disclosure the
// width of the screen and about a third of its height.
const CHART_DRAW_HEIGHT = 150;

export function BoardChart({ token }: { token: MemeToken }) {
  return (
    <div data-region="meme-chart" className="border-hairline rounded-card bg-surface border">
      <MemeChart token={token} height={CHART_DRAW_HEIGHT} />
    </div>
  );
}
