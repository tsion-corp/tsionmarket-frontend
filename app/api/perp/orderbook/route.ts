import { NextResponse, type NextRequest } from "next/server";

const HYPERLIQUID_INFO = "https://api.hyperliquid.xyz/info";

function validCoin(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9:_-]{1,64}$/.test(value);
}

function isBook(value: unknown): value is {
  coin: string;
  time: number;
  levels: [{ px: string; sz: string; n: number }[], { px: string; sz: string; n: number }[]];
} {
  if (!value || typeof value !== "object") return false;
  const book = value as { coin?: unknown; time?: unknown; levels?: unknown };
  if (
    typeof book.coin !== "string" ||
    typeof book.time !== "number" ||
    !Array.isArray(book.levels)
  ) {
    return false;
  }
  return book.levels.length === 2 && book.levels.every(Array.isArray);
}

/** Public Hyperliquid L2 depth, kept behind our own route for one browser contract. */
export async function GET(req: NextRequest) {
  const coin = req.nextUrl.searchParams.get("coin");
  if (!validCoin(coin)) {
    return NextResponse.json({ error: "Invalid market" }, { status: 400 });
  }

  try {
    const response = await fetch(HYPERLIQUID_INFO, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "l2Book", coin }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !isBook(payload)) {
      return NextResponse.json({ error: "Order book unavailable" }, { status: 502 });
    }
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Hyperliquid order book failed:", error);
    return NextResponse.json({ error: "Order book unavailable" }, { status: 502 });
  }
}
