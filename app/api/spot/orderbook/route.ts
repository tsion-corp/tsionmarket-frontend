import { NextResponse, type NextRequest } from "next/server";

const BINANCE_MARKET_DATA_HOSTS = [
  "https://data-api.binance.vision",
  "https://api.binance.com",
] as const;

export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{1,20}USDT$/.test(symbol)) {
    return NextResponse.json({ error: "Unsupported spot pair" }, { status: 400 });
  }

  for (const host of BINANCE_MARKET_DATA_HOSTS) {
    try {
      const response = await fetch(
        `${host}/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=20`,
        { signal: AbortSignal.timeout(5_000), cache: "no-store" }
      );
      if (!response.ok) continue;

      const tickerResponse = await fetch(
        `${host}/api/v3/ticker/24hr?symbol=${encodeURIComponent(symbol)}`,
        { signal: AbortSignal.timeout(5_000), cache: "no-store" }
      );

      const data = (await response.json()) as {
        bids?: [string, string][];
        asks?: [string, string][];
      };
      const ticker = tickerResponse.ok
        ? ((await tickerResponse.json()) as {
            highPrice?: string;
            lowPrice?: string;
            quoteVolume?: string;
          })
        : null;
      const numberOrNull = (value: string | undefined) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      };
      return NextResponse.json(
        {
          bids: data.bids ?? [],
          asks: data.asks ?? [],
          stats: {
            high24h: numberOrNull(ticker?.highPrice),
            low24h: numberOrNull(ticker?.lowPrice),
            volume24h: numberOrNull(ticker?.quoteVolume),
          },
        },
        { headers: { "Cache-Control": "public, s-maxage=1, stale-while-revalidate=2" } }
      );
    } catch {
      // Try Binance's regular public API host after the market-data-only host.
    }
  }

  return NextResponse.json(
    { error: "Order book provider unavailable" },
    { status: 502, headers: { "Cache-Control": "no-store" } }
  );
}
