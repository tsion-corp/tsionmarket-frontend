import "server-only";
import { fetchContractHistory } from "@/lib/server/llama-prices";

// Hourly price history for one token, from DefiLlama's free chart feed. It
// backs both the RWA detail chart and the 24h change we show for EVM assets,
// so one cached series serves both.
//
// This replaces Alchemy's historical-prices endpoint, which shares the metered
// Prices API capacity that was exhausted (429) for every user. DefiLlama
// carries the same chains and needs no key.

// A week of hourly closes: enough shape to read a trend without a series so
// dense it turns to noise at this width.
const WINDOW_HOURS = 168;

export interface HistoryPoint {
  // Unix seconds, ascending and unique — what the chart library requires.
  time: number;
  value: number;
}

// Chain id used by the RWA API -> the app's Alchemy-style network id. Kept as
// the allowlist the route validates against (a chain absent here has no chart).
export const CHAIN_TO_ALCHEMY_NETWORK: Record<string, string> = {
  solana: "solana-mainnet",
  base: "base-mainnet",
  ethereum: "eth-mainnet",
  arbitrum: "arb-mainnet",
  polygon: "polygon-mainnet",
};

// A week of hourly closes, or an empty series when the token has no history.
// Never throws: a missing chart is a dash, not a failed page.
export async function fetchTokenHistory(chain: string, address: string): Promise<HistoryPoint[]> {
  const network = CHAIN_TO_ALCHEMY_NETWORK[chain];
  if (!network) return [];
  return fetchContractHistory(network, address, WINDOW_HOURS);
}

// Percent move over the last 24 hours, read off the same series. Null when the
// history is too short to span a day.
export function change24hFrom(points: HistoryPoint[]): number | undefined {
  if (points.length < 2) return undefined;
  const last = points[points.length - 1];
  const cutoff = last.time - 24 * 3_600;
  // The first point at or after the cutoff is the reading a day ago.
  const earlier = points.find((p) => p.time >= cutoff) ?? points[0];
  if (earlier === last || earlier.value <= 0) return undefined;
  return ((last.value - earlier.value) / earlier.value) * 100;
}
