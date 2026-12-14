import { NextResponse, type NextRequest } from "next/server";
import { verifyRequest } from "@/lib/server/auth";
import {
  EVM_NETWORKS,
  fetchPortfolio,
  isRateLimitError,
  SOLANA_NETWORK,
} from "@/lib/server/alchemy";
import { parseFreshParam } from "@/lib/portfolio/fresh-scope";

const KNOWN_NETWORKS = [...EVM_NETWORKS, SOLANA_NETWORK];
const BASE_NETWORKS = ["base-mainnet"];

// Balances are public on-chain data. The auth check only gates use of our
// Alchemy key. The client passes its own embedded wallet addresses.
export async function GET(req: NextRequest) {
  const claims = await verifyRequest(req);
  if (!claims) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const evm = req.nextUrl.searchParams.get("evm") ?? undefined;
  const solana = req.nextUrl.searchParams.get("solana") ?? undefined;
  const requestedScope = req.nextUrl.searchParams.get("scope");
  if (requestedScope && requestedScope !== "base" && requestedScope !== "legacy") {
    return NextResponse.json({ error: "Invalid portfolio scope" }, { status: 400 });
  }
  const baseOnly = requestedScope === "base";
  // The migration's read of the OLD wallet: the whole wallet, not just the
  // allowlist's contracts — see PortfolioScope.
  const legacy = requestedScope === "legacy";
  // A caller that just traded needs to observe its own effect on the
  // networks it named; the short shared cache would otherwise hand back the
  // pre-trade snapshot. `fresh=1` still means every network.
  const fresh = parseFreshParam(
    req.nextUrl.searchParams.get("fresh"),
    baseOnly ? BASE_NETWORKS : KNOWN_NETWORKS
  );

  try {
    const portfolio = baseOnly
      ? await fetchPortfolio(evm, undefined, fresh, "base")
      : legacy
        ? await fetchPortfolio(evm, solana, fresh, "legacy")
        : await fetchPortfolio(evm, solana, fresh);
    return NextResponse.json(portfolio, {
      headers: {
        // Balances are live financial state: never let the browser or a shared
        // cache replay an older response. Server-side snapshot caching already
        // absorbs duplicate reads, and `fresh=1` bypasses that too when needed.
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Portfolio fetch failed:", error);
    // Preserve the rate-limit signal so the client's retry guard sees it and
    // backs off immediately instead of retrying into an already-throttled key.
    if (isRateLimitError(error)) {
      return NextResponse.json({ error: "Too many requests, try again shortly" }, { status: 429 });
    }
    return NextResponse.json({ error: "Could not load balances" }, { status: 502 });
  }
}
