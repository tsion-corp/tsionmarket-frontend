"use client";

import type { NormalizedOrderBook, OrderBookLevel } from "@/features/trade/lib/order-book";

interface OrderBookLabels {
  title: string;
  price: string;
  size: string;
  depth: string;
  spread: string;
  unavailable: string;
  loading: string;
  error: string;
}

interface OrderBookProps {
  book?: NormalizedOrderBook | null;
  labels: OrderBookLabels;
  state?: "ready" | "loading" | "unavailable" | "error";
  maxRows?: number;
}

function LevelRow({
  level,
  side,
  labels,
}: {
  level: OrderBookLevel;
  side: "ask" | "bid";
  labels: OrderBookLabels;
}) {
  return (
    <div
      className="relative grid grid-cols-[1fr_1fr_44px] items-center gap-2 px-3 py-1 text-[11px] tabular-nums"
      title={`${labels.price} ${level.price}, ${labels.size} ${level.size}, ${labels.depth} ${level.cumulativeSize}`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 ${side === "ask" ? "bg-down/10 right-0" : "bg-up/10 right-0"}`}
        style={{ width: `${Math.min(100, Math.max(0, level.depthPercent))}%` }}
      />
      <span className={`relative ${side === "ask" ? "text-down" : "text-up"}`}>{level.price}</span>
      <span className="relative text-right text-white/75">{level.size}</span>
      <span className="relative text-right text-white/40">{level.cumulativeSize}</span>
    </div>
  );
}

export function OrderBook({ book, labels, state = "unavailable", maxRows = 8 }: OrderBookProps) {
  const asks = book?.asks.slice(0, maxRows).reverse() ?? [];
  const bids = book?.bids.slice(0, maxRows) ?? [];
  const content =
    state === "loading" ? (
      <div className="space-y-2 px-3 py-6" aria-label={labels.loading}>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="h-4 animate-pulse rounded bg-white/8" />
        ))}
      </div>
    ) : state === "ready" && book ? (
      <>
        <div className="grid grid-cols-[1fr_1fr_44px] gap-2 px-3 pb-1 text-[10px] tracking-[0.08em] text-white/35 uppercase">
          <span>{labels.price}</span>
          <span className="text-right">{labels.size}</span>
          <span className="text-right">{labels.depth}</span>
        </div>
        <div aria-label={labels.title}>
          {asks.map((level) => (
            <LevelRow key={`ask-${level.price}`} level={level} side="ask" labels={labels} />
          ))}
          <div className="my-1 flex items-center justify-between border-y border-white/8 px-3 py-2 text-[11px] text-white/45">
            <span>{labels.spread}</span>
            <span className="font-medium text-white">{book.spread ?? "—"}</span>
          </div>
          {bids.map((level) => (
            <LevelRow key={`bid-${level.price}`} level={level} side="bid" labels={labels} />
          ))}
        </div>
      </>
    ) : (
      <div className="grid min-h-[220px] place-items-center px-6 text-center text-xs leading-5 text-white/45">
        {state === "error" ? labels.error : labels.unavailable}
      </div>
    );

  return (
    <section
      className="border-hairline bg-surface min-w-0 overflow-hidden rounded-3xl border"
      aria-label={labels.title}
    >
      <header className="flex items-center justify-between border-b border-white/8 px-4 py-3">
        <h2 className="text-sm font-semibold text-white">{labels.title}</h2>
        {state === "ready" ? (
          <span className="bg-up size-1.5 rounded-full" aria-label="live" />
        ) : null}
      </header>
      <div className="py-3">{content}</div>
    </section>
  );
}
