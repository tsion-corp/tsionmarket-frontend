import { NextResponse, type NextRequest } from "next/server";

const CACHE_SECONDS = 120;
const CACHE_CONTROL = `public, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=${CACHE_SECONDS * 2}`;

type CryptoPanicPost = {
  title?: string;
  url?: string;
  original_url?: string;
  published_at?: string;
  source?: { title?: string; domain?: string };
  votes?: { positive?: number; negative?: number; important?: number };
};

function sentiment(votes: CryptoPanicPost["votes"]): "Bullish" | "Bearish" | "Neutral" {
  const positive = votes?.positive ?? 0;
  const negative = votes?.negative ?? 0;
  if (positive > negative) return "Bullish";
  if (negative > positive) return "Bearish";
  return "Neutral";
}

export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{1,20}$/.test(symbol)) {
    return NextResponse.json({ error: "Unsupported asset symbol" }, { status: 400 });
  }

  const token = process.env.CRYPTOPANIC_API_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      { configured: false, error: "News provider is not configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const plan = process.env.CRYPTOPANIC_API_PLAN?.trim() || "developer";
  const params = new URLSearchParams({
    auth_token: token,
    public: "true",
    currencies: symbol,
    regions: "en",
    kind: "news",
    page: "1",
  });

  try {
    const response = await fetch(
      `https://cryptopanic.com/api/${encodeURIComponent(plan)}/v2/posts/?${params.toString()}`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (!response.ok) {
      const status = response.status === 401 ? 502 : response.status === 429 ? 429 : 502;
      return NextResponse.json(
        { configured: true, error: "News provider rejected the request" },
        { status, headers: { "Cache-Control": "no-store" } }
      );
    }

    const payload = (await response.json()) as { results?: CryptoPanicPost[] };
    const items = (payload.results ?? [])
      .filter((post) => post.title && (post.original_url || post.url))
      .map((post) => ({
        title: post.title as string,
        url: (post.original_url || post.url) as string,
        source: post.source?.title || post.source?.domain || "Unknown source",
        publishedAt: post.published_at || null,
        sentiment: sentiment(post.votes),
        important: (post.votes?.important ?? 0) > 0,
      }))
      .slice(0, 20);

    return NextResponse.json(
      { configured: true, provider: "CryptoPanic", items },
      { headers: { "Cache-Control": CACHE_CONTROL } }
    );
  } catch {
    return NextResponse.json(
      { configured: true, error: "News provider is unavailable" },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
