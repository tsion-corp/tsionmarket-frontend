import { NextResponse, type NextRequest } from "next/server";

const HYPERLIQUID_INFO = "https://api.hyperliquid.xyz/info";

function validCoin(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9:_-]{1,64}$/.test(value);
}

function isTrade(value: unknown): value is {
  coin: string;
  side: string;
  px: string;
  sz: string;
  time: number;
} {
  if (!value || typeof value !== "object") return false;
  const trade = value as Record<string, unknown>;
  return (
    typeof trade.coin === "string" &&
    typeof trade.side === "string" &&
    typeof trade.px === "string" &&
    typeof trade.sz === "string" &&
    typeof trade.time === "number"
  );
}

export async function GET(req: NextRequest) {
  const coin = req.nextUrl.searchParams.get("coin");
  if (!validCoin(coin)) return NextResponse.json({ error: "Invalid market" }, { status: 400 });

  try {
    const response = await fetch(HYPERLIQUID_INFO, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "recentTrades", coin }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(payload) || !payload.every(isTrade)) {
      return NextResponse.json({ error: "Recent trades unavailable" }, { status: 502 });
    }
    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Hyperliquid recent trades failed:", error);
    return NextResponse.json({ error: "Recent trades unavailable" }, { status: 502 });
  }
}
