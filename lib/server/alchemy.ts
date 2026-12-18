import "server-only";
import { alchemyFetch } from "@/lib/server/alchemy-keys";
import { cached } from "@/lib/server/response-cache";
import { fetchRwaRegistry, type RwaTokenInfo } from "@/lib/server/rwa-registry";
import { isSponsoredEvmNetwork } from "@/lib/trade/sponsored-evm";
import {
  confirmBaseTokens,
  fetchBuyableRegistry,
  type BuyableRegistry,
  type MemeRegistry,
  type MemeTokenInfo,
} from "@/lib/server/buyable-registry";
import { displaySymbol } from "@/lib/buy";
import { CONTRACTS, isPolymarketCollateral } from "@/lib/polymarket/config";
import { HOT_NETWORKS, readEvmPortfolioTokens } from "@/lib/server/portfolio-holdings";
import { freshFor, type FreshScope } from "@/lib/portfolio/fresh-scope";
import { fetchSolanaMintPrices } from "@/lib/server/solana-prices";
import { fetchNativePrices } from "@/lib/server/native-prices";
import { fetchSymbolPrices } from "@/lib/server/llama-prices";
import {
  evmHoldings,
  lambdaChain,
  solanaHoldings,
  type LambdaHolding,
} from "@/lib/server/drpc-data";

// Alchemy Portfolio API. One call returns native + ERC-20 + SPL balances with
// USD prices across every requested network. Key stays server-side.

// The chains we read holdings on: the networks a buy can settle to, so a bought
// asset shows on the chain it landed on. Keep in sync with SUPPORTED_CHAINS in
// lib/buy.ts.
//
// Every network past the original five passed two checks: an eth_chainId call
// against Alchemy's own RPC confirmed the chain ID, and a real call to this
// Portfolio API (assets/tokens/by-address, the endpoint fetchPortfolio below
// actually uses) accepted the network instead of returning "Unsupported
// network." The two do not agree on the same set — see the comment on
// SUPPORTED_CHAINS in lib/buy.ts for exactly which labels were dropped and
// why. This API also caps a request at 20 networks total ("Invalid number of
// networks (1-20 allowed)"), which is why fetchPortfolio below batches.
export const EVM_NETWORKS = [
  "base-mainnet",
  "eth-mainnet",
  "arb-mainnet",
  "opt-mainnet",
  "polygon-mainnet",
  "apechain-mainnet",
  "berachain-mainnet",
  "bnb-mainnet",
  "celo-mainnet",
  "gensyn-mainnet",
  "hyperliquid-mainnet",
  "ink-mainnet",
  "monad-mainnet",
  "robinhood-mainnet",
  "shape-mainnet",
  "soneium-mainnet",
  "unichain-mainnet",
  "worldchain-mainnet",
  "gnosis-mainnet",
  "linea-mainnet",
  "zksync-mainnet",
  "scroll-mainnet",
  "avax-mainnet",
  "blast-mainnet",
  "zora-mainnet",
  "ronin-mainnet",
  "abstract-mainnet",
  "mythos-mainnet",
];
export const SOLANA_NETWORK = "solana-mainnet";
const BASE_PORTFOLIO_NETWORKS = ["base-mainnet"] as const;
// "legacy" is the migration's read of the OLD wallet: the EVM side comes from
// Alchemy's Portfolio API (every token the wallet holds, not just the
// allowlist's contracts), and a held Base token the paged catalogue never
// reached is admitted when the platform can sell and price it (see
// confirmBaseTokens). Only the sponsored networks, since only those can be
// swept. Costlier per call than "all" — the old wallet is read a handful of
// times per user, ever, not every 30 seconds.
export type PortfolioScope = "all" | "base" | "legacy";
const LEGACY_EVM_NETWORKS = EVM_NETWORKS.filter(isSponsoredEvmNetwork);
// A balance below this is a rounding remnant we never ask the catalogue about
// (the same floor as DUST_MIN_BALANCE in features/migrate/lib/plan.ts).
const LEGACY_MIN_BALANCE = 1e-6;
// Held Solana mints neither price feed knows, admitted to the old-wallet read
// anyway (see the legacy scope below). Each becomes one sponsored transaction.
const LEGACY_UNPRICED_SOLANA_MINTS = 25;

// ── Discovering what a wallet actually holds ─────────────────────────────────
//
// The balance read only asks about contracts on the allowlist, and the
// allowlist's memecoin half is the TOP of a volume-ranked catalogue, walked
// page by page until a page times out. So whether you can see a token you own
// depends on where it ranked when the pages were walked: measured on staging,
// USWR sat at rank 35 one hour and ~7,839 the next, and a holding worth $0.96
// simply vanished from the portfolio in between.
//
// So the wallet is enumerated directly, and every held contract the allowlist
// does not already cover is confirmed with the catalogue by ADDRESS, where
// rank cannot reach it. That read is far heavier than a balance read (it pages
// through every airdrop the wallet has ever received), so it runs on its own
// slow clock and the fast balance polls reuse its answer.
const DISCOVERY_TTL_MS = 600_000;
// A cold discovery must not hold up the balances behind it: it enumerates
// every airdrop a wallet ever received, and the balance reads it delays have
// their own deadline — made to wait, they drop networks and the portfolio
// comes back EMPTIER than it would have without discovery at all. So the
// request waits only long enough for an answer that is essentially ready, and
// otherwise leaves the walk running in the background to fill the cache for
// the next poll (30s later). One refresh late beats a blank portfolio now.
const DISCOVERY_BUDGET_MS = 1_200;

// Base is the only chain the trade catalogue covers, so it is the only chain
// where an unlisted holding can be confirmed.
const DISCOVERY_NETWORK = "base-mainnet";
// Unknown contracts one discovery may ask the catalogue about. Every wallet
// in the app runs this, so it is deliberately below the migration's own cap:
// a wallet carrying hundreds of airdrops resolves its largest holdings and
// leaves the rest to later passes, rather than firing hundreds of lookups.
const DISCOVERY_MAX_LOOKUPS = 60;

async function discoverHeldBaseTokens(
  wallet: string,
  rwa: RwaRegistry,
  buyable: BuyableRegistry
): Promise<Map<string, MemeTokenInfo>> {
  // dRPC's Data API is the indexed "what does this wallet hold" read; the
  // Alchemy Portfolio read is only reached on a deployment that still uses it
  // (no dRPC key, or PORTFOLIO_TOKEN_SOURCE=alchemy).
  const lambda = await evmHoldings(wallet, [DISCOVERY_NETWORK]).catch(() => null);
  const rows = lambda
    ? lambda.holdings
        .filter((h) => h.network === DISCOVERY_NETWORK && h.contractAddress !== null)
        .map((h) => ({
          address: h.contractAddress!,
          raw: h.amountRaw,
          decimals: h.decimals,
        }))
    : (await fetchTokensByAddressPaged([{ address: wallet, networks: [DISCOVERY_NETWORK] }])).tokens
        .filter((t) => t.network === DISCOVERY_NETWORK && t.tokenAddress)
        .map((t) => ({
          address: t.tokenAddress!.toLowerCase(),
          raw: t.tokenBalance,
          decimals: t.tokenMetadata?.decimals ?? 18,
        }));
  const unknown = rows.filter((t) => {
    if (isAllowedHolding(DISCOVERY_NETWORK, t.address, false, rwa, buyable)) return false;
    return toNumber(toRawUnits(t.raw), t.decimals) >= LEGACY_MIN_BALANCE;
  });
  // Largest balance first, so a capped pass spends its lookups on the
  // holdings most likely to matter rather than on whatever Alchemy listed
  // first. Balance, not value: Alchemy prices almost none of these (that is
  // what the catalogue is for), so value would sort them all at zero.
  const byBalance = unknown
    .map((t) => ({
      address: t.address,
      balance: toNumber(toRawUnits(t.raw), t.decimals),
    }))
    .sort((a, b) => b.balance - a.balance);
  return confirmBaseTokens(
    byBalance.map((t) => t.address),
    DISCOVERY_MAX_LOOKUPS
  );
}

/**
 * Contracts this wallet holds that the allowlist does not already know, as
 * the catalogue describes them. Cached per wallet on the slow clock, and
 * abandoned (not failed) when it cannot answer inside the budget: an empty
 * answer costs the user a rank-dependent token for one more refresh, where
 * waiting costs them the whole portfolio.
 */
async function heldBeyondAllowlist(
  wallet: string,
  rwa: RwaRegistry,
  buyable: BuyableRegistry
): Promise<Map<string, MemeTokenInfo>> {
  // Not awaited past the budget: the walk carries on and writes the cache
  // whatever this request does with it.
  const discovery = cached(
    `portfolio:held:${wallet.toLowerCase()}`,
    () => discoverHeldBaseTokens(wallet, rwa, buyable),
    DISCOVERY_TTL_MS
  ).catch((error) => {
    console.error("Discovering held tokens failed", error);
    return new Map<string, MemeTokenInfo>();
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<Map<string, MemeTokenInfo>>((resolve) => {
    timer = setTimeout(() => resolve(new Map()), DISCOVERY_BUDGET_MS);
    timer.unref?.();
  });
  return Promise.race([discovery, budget]).finally(() => clearTimeout(timer));
}

// Folds discovered contracts into the registries the read and the normaliser
// both consult, so a confirmed holding is fetched, priced and labelled
// exactly like a catalogue-listed one.
function admit(
  confirmed: ReadonlyMap<string, MemeTokenInfo>,
  registries: { buyable: BuyableRegistry; meme: MemeRegistry }
): void {
  if (confirmed.size === 0) return;
  const buyable = (registries.buyable[DISCOVERY_NETWORK] ??= new Set());
  const meme = (registries.meme[DISCOVERY_NETWORK] ??= new Map());
  for (const [address, info] of confirmed) {
    buyable.add(address);
    if (!meme.has(address)) meme.set(address, info);
  }
}

// How a holding is classified for display: a native coin (ETH/POL/SOL), a
// stablecoin (USDC/USDT), a real-world asset (from the RWA registry), or any
// other token.
export type AssetKind = "coin" | "stablecoin" | "rwa" | "token";

export interface TokenBalance {
  symbol: string;
  name: string;
  network: string;
  address: string | null;
  decimals: number;
  // What kind of asset this is, for the holdings "Type" column.
  kind: AssetKind;
  balance: number;
  // Exact on-chain balance in base units, as a decimal string. `balance` is a
  // lossy float for display; `rawBalance` is the precise integer to send so a
  // "max" never rounds above what the wallet actually holds.
  rawBalance: string;
  priceUsd: number;
  valueUsd: number;
  logo: string | null;
  // In the trade-service meme catalog: sells route through the meme trade
  // sheet, not Dextopus (which cannot quote these tokens).
  meme?: boolean;
}

export interface Portfolio {
  totalUsd: number;
  tokens: TokenBalance[];
  // Networks that did not answer in time, when any did not. Their holdings
  // are absent from `tokens`, so the total is a floor, not the balance.
  missing?: string[];
}

export interface AlchemyToken {
  network: string;
  tokenAddress?: string | null;
  tokenBalance: string;
  tokenMetadata?: { decimals?: number; logo?: string; name?: string; symbol?: string };
  tokenPrices?: { currency: string; value: string }[];
}

function toRawUnits(hexOrDec: string): bigint {
  return hexOrDec.startsWith("0x") ? BigInt(hexOrDec) : BigInt(hexOrDec || "0");
}

function toNumber(raw: bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

// Native gas tokens come back from Alchemy with no contract metadata, so we
// resolve their identity per network. Without this, native ETH/POL/SOL shows as
// an "unknown token" AND the gas check (which matches on symbol) fails, which is
// why funded gas still read as "no gas".
//
// Symbol, name, and decimals for the networks past the original six came from
// viem's chain registry (already a dependency here), looked up by chain ID.
// One override: viem's entry for chain ID 999 is a stale "Zora Goerli Testnet"
// left over from a retired network, not hyperliquid-mainnet, which now also
// uses that chain ID. HYPE/18 came from Hyperliquid's own docs instead.
// mythos-mainnet has no entry: it is not in viem's registry and no other
// source was confirmed, so its native balance is not resolved. ERC-20 tokens
// bought there still work, since that path does not depend on this map. No
// entry exists for a network the Portfolio API itself does not support (see
// the comment on EVM_NETWORKS above) — there is nothing to resolve a native
// balance from if the network is never queried.
const NATIVE_TOKEN: Record<string, { symbol: string; name: string; decimals: number }> = {
  "eth-mainnet": { symbol: "ETH", name: "Ethereum", decimals: 18 },
  "base-mainnet": { symbol: "ETH", name: "Ethereum", decimals: 18 },
  "arb-mainnet": { symbol: "ETH", name: "Ethereum", decimals: 18 },
  "opt-mainnet": { symbol: "ETH", name: "Ethereum", decimals: 18 },
  "polygon-mainnet": { symbol: "POL", name: "Polygon", decimals: 18 },
  "solana-mainnet": { symbol: "SOL", name: "Solana", decimals: 9 },
  "apechain-mainnet": { symbol: "APE", name: "ApeCoin", decimals: 18 },
  "berachain-mainnet": { symbol: "BERA", name: "BERA Token", decimals: 18 },
  "bnb-mainnet": { symbol: "BNB", name: "BNB", decimals: 18 },
  "celo-mainnet": { symbol: "CELO", name: "CELO", decimals: 18 },
  "gensyn-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "hyperliquid-mainnet": { symbol: "HYPE", name: "Hyperliquid", decimals: 18 },
  "ink-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "monad-mainnet": { symbol: "MON", name: "Monad", decimals: 18 },
  "robinhood-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "shape-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "soneium-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "unichain-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "worldchain-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "gnosis-mainnet": { symbol: "XDAI", name: "xDAI", decimals: 18 },
  "linea-mainnet": { symbol: "ETH", name: "Linea Ether", decimals: 18 },
  "zksync-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "scroll-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "avax-mainnet": { symbol: "AVAX", name: "Avalanche", decimals: 18 },
  "blast-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "zora-mainnet": { symbol: "ETH", name: "Ether", decimals: 18 },
  "ronin-mainnet": { symbol: "RON", name: "RON", decimals: 18 },
  "abstract-mainnet": { symbol: "ETH", name: "ETH", decimals: 18 },
};

// The symbols to ask the by-symbol price endpoint for when a native balance
// comes back unpriced. Derived from NATIVE_TOKEN rather than written out, so a
// chain added there can never be left unpriced.
//
// This is not a rare fallback. The Portfolio API prices native ETH on
// eth-mainnet and base-mainnet but returns an EMPTY tokenPrices array for the
// native coin of every chain past the original set — verified live against
// apechain-mainnet (APE) and hyperliquid-mainnet (HYPE). This list used to be a
// hard-coded ["ETH", "POL", "SOL"], so a bought APE or a swapped HYPE was
// fetched correctly, valued at $0, and then dropped by the holdings table,
// whose "hide zero-value assets" toggle defaults on: the owner was told they
// held nothing. Two users reported exactly that, on exactly those two chains.
// All twelve symbols resolve against the price endpoint, and twelve is inside
// its 25-symbol per-request cap, so this stays one upstream call.
export const NATIVE_PRICE_SYMBOLS = [
  ...new Set(Object.values(NATIVE_TOKEN).map((t) => t.symbol)),
].sort();

// The stablecoins we always surface per chain. Balances come from Alchemy; a
// tracked stablecoin the user doesn't hold still shows as a zero row so the
// portfolio reflects the full supported set (4 chains x USDC/USDT) for everyone.
const TRACKED_STABLES: Record<string, { symbol: "USDC" | "USDT"; address: string }[]> = {
  "base-mainnet": [
    { symbol: "USDC", address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" },
    { symbol: "USDT", address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2" },
  ],
  "arb-mainnet": [
    { symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
    { symbol: "USDT", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9" },
  ],
  "polygon-mainnet": [
    { symbol: "USDC", address: "0x3c499c542cEF5E3811e1192cE70d8cC03d5c3359" },
    { symbol: "USDT", address: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F" },
  ],
  "solana-mainnet": [
    { symbol: "USDC", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
    { symbol: "USDT", address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" },
  ],
};

const STABLE_NAME: Record<string, string> = { USDC: "USD Coin", USDT: "Tether" };

// The chains we track. Native gas tokens are only shown on these. Kept as
// exactly the keys of NATIVE_TOKEN: a chain here without an entry there would
// let a native balance past the allowlist and then drop it anyway for having
// no resolvable symbol, which is why mythos-mainnet stays out of both.
const TRACKED_CHAINS = new Set(Object.keys(NATIVE_TOKEN));

// Non-stablecoin assets we still recognize (e.g. swappable cbBTC on Base),
// lowercased address per network.
const ALLOWED_EXTRA: Record<string, string[]> = {
  "base-mainnet": [
    "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf", // cbBTC
    "0xcbd06e5a2b0c65597161de254aa074e489deb510", // cbDOGE, verified on-chain: symbol "cbDOGE", 8 decimals
  ],
};

function isTrackedStable(network: string, address: string | null): boolean {
  if (!address) return false;
  const lower = address.toLowerCase();
  return (TRACKED_STABLES[network] ?? []).some((s) => s.address.toLowerCase() === lower);
}

type RwaRegistry = Record<string, Map<string, RwaTokenInfo>>;

// Strict allowlist: only native gas tokens on tracked chains, tracked
// stablecoins, recognized extras, and registered RWA tokens ever appear.
// Everything else — airdrop spam and fake tokens with fabricated prices — is
// hidden for every user.
export function isAllowedHolding(
  network: string,
  address: string | null,
  isNative: boolean,
  rwa: RwaRegistry,
  buyable: BuyableRegistry
): boolean {
  if (isNative) return TRACKED_CHAINS.has(network);
  if (!address) return false;
  const lower = address.toLowerCase();
  return (
    isTrackedStable(network, address) ||
    isPolymarketCollateral(network, address) ||
    (ALLOWED_EXTRA[network] ?? []).includes(lower) ||
    (rwa[network]?.has(lower) ?? false) ||
    (buyable[network]?.has(lower) ?? false)
  );
}

// Alchemy still tags Polygon results with its legacy "matic-mainnet" id even
// when we request "polygon-mainnet". Canonicalize so native POL resolves and the
// rest of the app (labels, gas checks, funding) sees one consistent network id.
const NETWORK_ALIAS: Record<string, string> = { "matic-mainnet": "polygon-mainnet" };

// Every contract the allowlist can admit on `network`, lowercased and
// deduplicated: what the on-chain read asks for, so nothing outside the
// allowlist is ever fetched. Mirrors isAllowedHolding's non-native branches.
export function allowedContracts(
  network: string,
  rwa: RwaRegistry,
  buyable: BuyableRegistry
): string[] {
  const out = new Set<string>();
  for (const stable of TRACKED_STABLES[network] ?? []) out.add(stable.address.toLowerCase());
  if (network === "polygon-mainnet") out.add(CONTRACTS.pusd.toLowerCase());
  for (const extra of ALLOWED_EXTRA[network] ?? []) out.add(extra.toLowerCase());
  for (const address of rwa[network]?.keys() ?? []) out.add(address.toLowerCase());
  for (const address of buyable[network] ?? []) out.add(address.toLowerCase());
  return [...out];
}

function normalize(
  tokens: AlchemyToken[],
  rwa: RwaRegistry,
  buyable: BuyableRegistry,
  meme: MemeRegistry,
  // Second-opinion prices for native coins Alchemy returned unpriced, by
  // network. See lib/server/native-prices.ts.
  nativePrices: ReadonlyMap<string, number> = new Map()
): TokenBalance[] {
  const out: TokenBalance[] = [];
  for (const t of tokens) {
    const network = NETWORK_ALIAS[t.network] ?? t.network;
    const isNative = t.tokenAddress == null;
    const address = t.tokenAddress ?? null;
    // Strict allowlist — only recognized tokens (tracked stables, cbBTC, RWAs,
    // and buyable-catalog tokens) ever appear, so no spam or fake token can reach
    // any user's portfolio.
    if (!isAllowedHolding(network, address, isNative, rwa, buyable)) continue;

    const rwaInfo = address ? rwa[network]?.get(address.toLowerCase()) : undefined;
    const native = isNative ? NATIVE_TOKEN[network] : undefined;
    const decimals = native?.decimals ?? t.tokenMetadata?.decimals ?? 18;
    const rawUnits = toRawUnits(t.tokenBalance);
    const balance = toNumber(rawUnits, decimals);
    if (balance <= 0) continue;
    // Resolve identity, falling back to the RWA registry for tokens Alchemy
    // returns without metadata.
    const symbol = native?.symbol ?? t.tokenMetadata?.symbol ?? rwaInfo?.symbol;
    if (!symbol) continue;
    const memeInfo = address ? meme[network]?.get(address.toLowerCase()) : undefined;
    const predictionCollateral = isPolymarketCollateral(network, address);
    const usdPrice = t.tokenPrices?.find((p) => p.currency === "usd");
    let priceUsd = usdPrice ? parseFloat(usdPrice.value) : 0;
    if (priceUsd === 0 && rwaInfo) priceUsd = rwaInfo.priceUsd;
    // A native coin Alchemy did not price (HYPE on HyperEVM, seen live) is a
    // real balance with a real market; without a figure it read as $0.00 and
    // dropped below every value floor downstream.
    if (priceUsd === 0 && isNative) priceUsd = nativePrices.get(network) ?? 0;
    // Memecoins: Alchemy rarely prices them, but the trade catalog does. When
    // the catalog cannot either, the price stays unknown (0 here, which the
    // holdings list reads as unpriced and labels "Valuation unavailable").
    if (priceUsd === 0 && memeInfo && memeInfo.priceUsd !== null) priceUsd = memeInfo.priceUsd;
    // Alchemy sometimes returns an empty price array for a tracked stablecoin
    // (Polygon USDC has done this). They are dollar-pegged, so value a held
    // balance at $1 rather than $0, which would hide a real holding.
    if (priceUsd === 0 && (isTrackedStable(network, address) || predictionCollateral)) priceUsd = 1;
    // A wrapped representation (cbBTC, cbDOGE) displays as the coin it
    // represents, not its own contract ticker or on-chain name — the raw
    // resolved symbol above still governs identity checks (isTrackedStable,
    // the network value, sell/send routing), and the contract's own
    // name/symbol/network are unchanged on-chain; only what is shown to the
    // user changes. kind is display-only everywhere it is read (the type
    // pill, the balance breakdown bucket) so aliasing it directly is safe —
    // unlike network, nothing downstream needs it to stay "token".
    const shownSymbol = displaySymbol(symbol);
    const aliased = shownSymbol !== symbol;
    const kind: AssetKind = aliased
      ? "coin"
      : isNative
        ? "coin"
        : rwaInfo
          ? "rwa"
          : isTrackedStable(network, address) || predictionCollateral
            ? "stablecoin"
            : "token";
    out.push({
      symbol: shownSymbol,
      name: aliased ? shownSymbol : (native?.name ?? t.tokenMetadata?.name ?? symbol),
      network,
      address,
      decimals,
      kind,
      balance,
      rawBalance: rawUnits.toString(),
      priceUsd,
      valueUsd: balance * priceUsd,
      logo: t.tokenMetadata?.logo ?? rwaInfo?.logo ?? memeInfo?.logo ?? null,
      meme: memeInfo != null,
    });
  }
  return out;
}

// Ensures every supported chain's native token and tracked stablecoins appear,
// even at a zero balance, so the holdings list is a consistent picture of the
// supported set. Held assets stay on top (sorted by value); zero rows follow in
// chain order.
async function withTrackedBaseline(
  held: TokenBalance[],
  networks: readonly string[]
): Promise<TokenBalance[]> {
  const present = new Set(held.map((t) => `${t.network}:${(t.address ?? "native").toLowerCase()}`));
  const nativeSymbols = [
    ...new Set(
      networks.flatMap((network) => {
        const native = NATIVE_TOKEN[network];
        return native ? [native.symbol] : [];
      })
    ),
  ];
  const nativePrices = await fetchPrices(nativeSymbols).catch(() => [] as SymbolPrice[]);
  const priceOf = (symbol: string) => nativePrices.find((p) => p.symbol === symbol)?.priceUsd ?? 0;

  const baseline: TokenBalance[] = [];
  for (const network of networks) {
    const native = NATIVE_TOKEN[network];
    if (native && !present.has(`${network}:native`)) {
      baseline.push({
        symbol: native.symbol,
        name: native.name,
        network,
        address: null,
        decimals: native.decimals,
        kind: "coin",
        balance: 0,
        rawBalance: "0",
        priceUsd: priceOf(native.symbol),
        valueUsd: 0,
        logo: null,
      });
    }
    for (const stable of TRACKED_STABLES[network] ?? []) {
      if (present.has(`${network}:${stable.address.toLowerCase()}`)) continue;
      baseline.push({
        symbol: stable.symbol,
        name: STABLE_NAME[stable.symbol] ?? stable.symbol,
        network,
        address: stable.address,
        decimals: 6,
        kind: "stablecoin",
        balance: 0,
        rawBalance: "0",
        priceUsd: 1,
        valueUsd: 0,
        logo: null,
      });
    }
  }

  // Alchemy returns a native balance with no price for every chain outside the
  // original set, and occasionally for one inside it (POL has done this).
  // Backfill from the by-symbol price so a gas token is never valued at $0 when
  // it shouldn't be — a $0 value is what makes a real holding disappear from the
  // holdings table entirely.
  const patched = held.map((t) => {
    if (t.address === null && t.priceUsd === 0 && priceOf(t.symbol) > 0) {
      const price = priceOf(t.symbol);
      return { ...t, priceUsd: price, valueUsd: t.balance * price };
    }
    return t;
  });

  const heldSorted = patched.sort((a, b) => b.valueUsd - a.valueUsd);
  return [...heldSorted, ...baseline];
}

export interface SymbolPrice {
  symbol: string;
  priceUsd: number;
}

export function isRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("429") || message.includes("rate limit") || message.includes("too many");
}

// Short in-memory cache so a burst of near-simultaneous requests — multiple
// browser tabs on the same wallet, every dashboard section re-rendering on
// load, the native-price lookup below that every user's portfolio fetch
// triggers with the identical NATIVE_PRICE_SYMBOLS key — collapses into one
// upstream Alchemy call instead of one per caller. Short enough that it never
// reads as stale next to the 30s client poll interval; it only absorbs
// bursts. In-process only: fine for smoothing load, not meant to survive a
// restart or span multiple server instances.
// Both of these sat BELOW the 60s client poll, which meant a repeat poll could
// never hit them: the snapshot expired before the next request arrived, so the
// cache only ever absorbed concurrent duplicates and every user paid full price
// on their own timer. Measured on the dev server, /api/prices was being 429'd
// by the provider while this window was 45s.
//
// Above the poll interval, a poll lands inside the previous snapshot roughly
// half the time. Prices are keyed by the symbol set and shared by every user,
// so this is close to free; balances are per wallet, and a background read of
// a balance up to 75s old is the same staleness the 60s poll already implies.
// Transaction flows bypass this cache explicitly (`fresh=1`) when they need to
// observe their own writes, so lengthening it cannot make a trade look like it
// did nothing. It also makes the snapshot activity borrows actually warm: that
// read shares this key, and at 15s it missed on nearly every sweep.
const PORTFOLIO_CACHE_TTL_MS = 75_000;
const INCOMPLETE_CACHE_TTL_MS = 5_000;
// How long a price is trusted. Matches the response-cache window the DefiLlama
// feed itself uses (lib/server/llama-prices), so a poll never outlives it.

// Which indexed provider a portfolio is read from. dRPC's Data API is the
// default (lib/server/drpc-data.ts); "alchemy" keeps the older Portfolio API
// read for a deployment that still has Alchemy capacity and for the fallback
// below when dRPC cannot answer at all.
export type TokenSource = "lambda" | "alchemy";

function tokenSource(): TokenSource {
  return process.env.PORTFOLIO_TOKEN_SOURCE?.trim().toLowerCase() === "alchemy"
    ? "alchemy"
    : "lambda";
}

// The dRPC Data API rows, in the shape the Alchemy read produced so the one
// normaliser below handles both. Balances become raw decimal strings and the
// price a single usd entry, which is exactly what the Alchemy rows carry.
function lambdaTokens(holdings: readonly LambdaHolding[]): AlchemyToken[] {
  return holdings.map((h) => ({
    network: h.network,
    tokenAddress: h.contractAddress,
    tokenBalance: h.amountRaw,
    tokenMetadata: {
      decimals: h.decimals,
      ...(h.symbol ? { symbol: h.symbol } : {}),
      ...(h.name ? { name: h.name } : {}),
      ...(h.iconUrl ? { logo: h.iconUrl } : {}),
    },
    tokenPrices: h.priceUsd > 0 ? [{ currency: "usd", value: String(h.priceUsd) }] : [],
  }));
}

// Read a wallet through dRPC's Data API. One chain failing yields the other
// chains plus that chain's name in `missing`, exactly as a partial Alchemy
// answer did; a total dRPC failure returns null so the caller can fall back.
async function readLambdaPortfolio(
  evm: string | undefined,
  solana: string | undefined,
  evmNetworks: readonly string[],
  includeSolana: boolean
): Promise<{ tokens: AlchemyToken[]; missing: string[] } | null> {
  const [evmRead, solanaRead] = await Promise.allSettled([
    evm ? evmHoldings(evm, evmNetworks) : Promise.resolve(null),
    includeSolana && solana ? solanaHoldings(solana) : Promise.resolve(null),
  ]);
  const tokens: AlchemyToken[] = [];
  const missing: string[] = [];
  let answered = 0;
  if (evmRead.status === "fulfilled" && evmRead.value) {
    answered += 1;
    missing.push(...evmRead.value.missing);
    tokens.push(...lambdaTokens(evmRead.value.holdings));
  } else if (evmRead.status === "rejected") {
    console.error("fetchPortfolio: dRPC Data API EVM read failed", evmRead.reason);
    missing.push(...(evm ? evmNetworks.filter((n) => lambdaChain(n) !== null) : []));
  }
  if (solanaRead.status === "fulfilled" && solanaRead.value) {
    answered += 1;
    tokens.push(...lambdaTokens(solanaRead.value));
  } else if (solanaRead.status === "rejected") {
    console.error("fetchPortfolio: dRPC Data API Solana read failed", solanaRead.reason);
    missing.push(SOLANA_NETWORK);
  }
  return answered === 0 ? null : { tokens, missing };
}

// The Alchemy Portfolio API read, kept as the fallback for a deployment that
// still has Alchemy capacity (PORTFOLIO_TOKEN_SOURCE=alchemy).
async function readAlchemyTokens(
  evm: string | undefined,
  solana: string | undefined,
  evmNetworks: readonly string[],
  includeSolana: boolean,
  fresh: FreshScope | null
): Promise<AlchemyToken[]> {
  const requests: Promise<AlchemyToken[]>[] = [];
  const missing: string[] = [];
  if (evm) {
    requests.push(
      fetchTokensByAddressPaged([{ address: evm, networks: [...evmNetworks] }]).then((read) => {
        if (read.truncated) missing.push(...evmNetworks);
        return read.tokens;
      })
    );
  }
  if (includeSolana && solana) {
    requests.push(
      cached(
        `portfolio:solana:${solana}`,
        () => fetchTokensByAddress([{ address: solana, networks: [SOLANA_NETWORK] }]),
        PORTFOLIO_CACHE_TTL_MS,
        freshFor(fresh, SOLANA_NETWORK)
      )
    );
  }
  const batchResults = await Promise.allSettled(requests);
  const failed = batchResults.filter((r) => r.status === "rejected");
  if (failed.length > 0 && failed.length === batchResults.length) {
    throw (failed[0] as PromiseRejectedResult).reason;
  }
  if (failed.length > 0) {
    console.error(
      `fetchPortfolio: ${failed.length}/${batchResults.length} Alchemy batches failed`,
      failed.map((r) => (r as PromiseRejectedResult).reason)
    );
  }
  return batchResults
    .filter((r): r is PromiseFulfilledResult<AlchemyToken[]> => r.status === "fulfilled")
    .flatMap((r) => r.value);
}

// Alchemy's by-symbol price endpoint refuses more than 25 symbols in one
// request ("Maximum 25 symbols per request", verified live). The client folds
// every dashboard section's symbols into one call on purpose, and the spot
// list now runs well past 25, so the split has to happen here.
export const PRICE_SYMBOLS_PER_REQUEST = 25;

/**
 * USD per trading symbol, from DefiLlama's free feed (lib/server/llama-prices).
 *
 * This used to be Alchemy's Prices API, which is metered per compute unit and
 * answered 429 to every user once the app's monthly capacity was spent. Symbols
 * DefiLlama does not know are left out, which the caller reads as unpriced.
 */
export async function fetchPrices(symbols: string[]): Promise<SymbolPrice[]> {
  if (symbols.length === 0) return [];
  const prices = await fetchSymbolPrices(symbols);
  return [...prices.entries()].map(([symbol, priceUsd]) => ({ symbol, priceUsd }));
}

// The API paginates: a wallet queried across many networks at once easily
// exceeds one page (100 tokens here — this wallet alone has accumulated
// far more than that in spam/airdrop tokens across the now-larger network
// list), and a real holding can land on any page, not just the first. A
// response can also carry both `data.tokens` (whatever it did resolve) and
// a top-level `error` for the networks it could not (verified live: one
// specific network failing this way did not fail the whole batch) — neither
// case is an HTTP failure, so alchemyFetch's ok check does not see either of
// them; both are handled here instead.
const MAX_PAGES = 10;

async function fetchTokensByAddress(
  addresses: { address: string; networks: string[] }[]
): Promise<AlchemyToken[]> {
  return (await fetchTokensByAddressPaged(addresses)).tokens;
}

// Same read, but says when the page budget ran out before the wallet did:
// a holding can sit on any page, so a truncated read is a floor, not the
// balance, and the caller must not present it as complete.
async function fetchTokensByAddressPaged(
  addresses: { address: string; networks: string[] }[]
): Promise<{ tokens: AlchemyToken[]; truncated: boolean }> {
  const out: AlchemyToken[] = [];
  let pageKey: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = JSON.stringify({
      addresses,
      withMetadata: true,
      withPrices: true,
      includeNativeTokens: true,
      includeErc20Tokens: true,
      ...(pageKey ? { pageKey } : {}),
    });
    const res = await alchemyFetch(
      (key) => `https://api.g.alchemy.com/data/v1/${key}/assets/tokens/by-address`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body }
    );
    const data = await res.json();
    out.push(...(data?.data?.tokens ?? []));
    pageKey = data?.data?.pageKey ?? undefined;
    if (!pageKey) break;
  }
  return { tokens: out, truncated: pageKey !== undefined };
}

// `fresh` names the networks a caller must see re-read from the chain
// because it just changed them; every other network answers from its own
// cache. "all" is the legacy sweep (ADR-2026-09-09-portfolio-refresh-scope).
export async function fetchPortfolio(
  evm?: string,
  solana?: string,
  fresh: FreshScope | null = null,
  scope: PortfolioScope = "all"
): Promise<Portfolio> {
  const includeSolana = scope !== "base" && Boolean(solana);
  if (!evm && !includeSolana) return { totalUsd: 0, tokens: [] };
  const evmNetworks =
    scope === "base"
      ? BASE_PORTFOLIO_NETWORKS
      : scope === "legacy"
        ? LEGACY_EVM_NETWORKS
        : EVM_NETWORKS;
  const cacheKey =
    scope === "base"
      ? `portfolio:base:${evm ?? ""}`
      : `portfolio:${scope === "legacy" ? "legacy:" : ""}${evm ?? ""}:${solana ?? ""}`;
  const skipCache = fresh !== null;
  return cached(
    cacheKey,
    async (): Promise<Portfolio> => {
      let rwa: RwaRegistry = {};
      let registries: { buyable: BuyableRegistry; meme: MemeRegistry } = {
        buyable: {},
        meme: {},
      };
      if (scope === "all") {
        // Dynamic catalogs are part of the complete portfolio. Chess only
        // needs Base gas and its fixed funding assets, so its fast path does
        // not wait on these unrelated services.
        [rwa, registries] = await Promise.all([fetchRwaRegistry(), fetchBuyableRegistry()]);
      }

      // EVM balances come from the chain through the read pool (see
      // lib/server/portfolio-holdings); Solana still uses the Portfolio API
      // until its own change.
      // What the wallet holds beyond the allowlist, resolved BEFORE the read
      // below asks for contracts — the balance read only fetches what the
      // allowlist names, so a contract admitted afterwards would have no
      // balance to show. The legacy scope enumerates the wallet itself and
      // admits from that, so it does not need this.
      if (evm && scope !== "legacy" && evmNetworks.includes(DISCOVERY_NETWORK)) {
        admit(await heldBeyondAllowlist(evm, rwa, registries.buyable), registries);
      }

      // Token balances come from an indexed provider, because only an index
      // answers "what does this wallet hold" — the chain itself can only
      // answer for contracts we already name. dRPC's Data API is the default
      // (lib/server/drpc-data.ts); the allowlist-scoped EVM path still reads
      // through the on-chain pool (lib/server/portfolio-holdings), and the
      // Alchemy Portfolio API remains the fallback when dRPC cannot answer.
      const source = tokenSource();
      let tokensFromBatches: AlchemyToken[] = [];
      let missing: string[] = [];
      if (source === "lambda" && (scope !== "all" || !evm)) {
        // Whole-wallet scopes ("base", "legacy") and the Solana-only read:
        // the indexed provider is the read, and the allowlist below decides
        // what is shown.
        const read = await readLambdaPortfolio(
          evm,
          solana,
          evmNetworks,
          includeSolana ? true : false
        );
        // The Base-only read is entirely covered by the on-chain allowlist
        // path. If the indexed provider failed or left Base incomplete, read
        // the chain directly rather than handing back an empty Base snapshot
        // (or falling through to a second metered portfolio provider).
        const baseNeedsChainRead =
          scope === "base" && Boolean(evm) && (!read || read.missing.includes(DISCOVERY_NETWORK));
        if (read && !baseNeedsChainRead) {
          tokensFromBatches = read.tokens;
          missing = [...new Set([...missing, ...read.missing])];
        } else if (scope === "base" && evm) {
          const sweep = await readEvmPortfolioTokens(
            evm,
            evmNetworks,
            (network) => allowedContracts(network, rwa, registries.buyable),
            fresh
          );
          tokensFromBatches = sweep.tokens;
          missing = sweep.missing;
        } else if (!evm && !includeSolana) {
          tokensFromBatches = [];
        } else {
          console.error("fetchPortfolio: dRPC Data API unavailable; using the Alchemy read");
          tokensFromBatches = await readAlchemyTokens(
            evm,
            solana,
            evmNetworks,
            includeSolana,
            fresh
          );
        }
      } else if (source === "lambda" && evm) {
        // The "all" scope keeps the on-chain read for EVM — it asks only the
        // allowlisted contracts, so no spam token is ever priced or shown —
        // and takes Solana from the indexed provider.
        const [evmSweep, solanaRead] = await Promise.allSettled([
          readEvmPortfolioTokens(
            evm,
            evmNetworks,
            (network) => allowedContracts(network, rwa, registries.buyable),
            fresh
          ),
          includeSolana && solana
            ? cached(
                `portfolio:solana:${solana}`,
                async () => lambdaTokens((await solanaHoldings(solana)) ?? []),
                PORTFOLIO_CACHE_TTL_MS,
                freshFor(fresh, SOLANA_NETWORK)
              )
            : Promise.resolve([] as AlchemyToken[]),
        ]);
        if (evmSweep.status === "fulfilled") {
          missing = evmSweep.value.missing;
          tokensFromBatches.push(...evmSweep.value.tokens);
        } else {
          // Never a silent zero for a chain the wallet lives on.
          missing = [...evmNetworks];
        }
        if (solanaRead.status === "fulfilled") {
          tokensFromBatches.push(...solanaRead.value);
        } else {
          console.error("fetchPortfolio: Solana read failed", solanaRead.reason);
          missing.push(SOLANA_NETWORK);
        }
      } else {
        tokensFromBatches = await readAlchemyTokens(evm, solana, evmNetworks, includeSolana, fresh);
      }
      if (scope === "legacy") {
        // Held Base tokens the paged catalogue never reached: ask about each by
        // address, and treat the ones the platform can sell exactly like a
        // listed coin. Alchemy prices almost none of these (verified live: 82
        // held memecoins, not one with a price), so the catalogue's own price
        // is the only one there is — which is also what decides whether the
        // holding clears the sweep floor. Spam that the platform cannot sell
        // comes back empty and is remembered as such for ten minutes.
        const unknown = tokensFromBatches.filter((t) => {
          if (t.network !== "base-mainnet" || !t.tokenAddress) return false;
          const address = t.tokenAddress.toLowerCase();
          if (isAllowedHolding(t.network, address, false, rwa, registries.buyable)) return false;
          const decimals = t.tokenMetadata?.decimals ?? 18;
          return toNumber(toRawUnits(t.tokenBalance), decimals) >= LEGACY_MIN_BALANCE;
        });
        const confirmed = await confirmBaseTokens(
          unknown.map((t) => t.tokenAddress!.toLowerCase())
        );
        if (confirmed.size > 0) {
          const buyable = (registries.buyable["base-mainnet"] ??= new Set());
          const meme = (registries.meme["base-mainnet"] ??= new Map());
          for (const [address, info] of confirmed) {
            buyable.add(address);
            if (!meme.has(address)) meme.set(address, info);
          }
        }
        // Solana has no catalogue to ask, and its allowlist is SOL, USDC and
        // USDT — so every other mint the old wallet held was dropped right
        // here, and the migration never saw a person's Solana tokens at all.
        // A price is the gate instead: a mint with a price has a market, and
        // a held balance of it is money the sweep can move (the Solana leg
        // sends any SPL or Token-2022 mint, creating the destination account
        // as it goes). Alchemy prices the majors; for the rest DefiLlama is
        // asked (seen live: 5,600 PRCL with no Alchemy price). A mint neither
        // can price is spam or too thin to value, and the sweep's value floor
        // would drop it anyway.
        const buyableSolana = (registries.buyable[SOLANA_NETWORK] ??= new Set());
        const unpricedMints: string[] = [];
        for (const t of tokensFromBatches) {
          if (t.network !== SOLANA_NETWORK || !t.tokenAddress) continue;
          const decimals = t.tokenMetadata?.decimals ?? 9;
          if (toNumber(toRawUnits(t.tokenBalance), decimals) < LEGACY_MIN_BALANCE) continue;
          const usd = t.tokenPrices?.find((p) => p.currency === "usd");
          if (usd && parseFloat(usd.value) > 0) buyableSolana.add(t.tokenAddress.toLowerCase());
          else unpricedMints.push(t.tokenAddress);
        }
        if (unpricedMints.length > 0) {
          const second = await fetchSolanaMintPrices(unpricedMints);
          const meme = (registries.meme[SOLANA_NETWORK] ??= new Map());
          for (const [mint, priceUsd] of second) {
            const lower = mint.toLowerCase();
            buyableSolana.add(lower);
            // The normaliser reads a catalogue price from here when Alchemy
            // has none; the logo slot stays empty and Alchemy's is used.
            if (!meme.has(lower)) meme.set(lower, { logo: null, priceUsd });
          }
          // A mint neither feed prices is still the user's, and the Solana
          // leg can send any mint. A price gate here meant a held token with
          // a thin market (PRCL, seen live) never even appeared in the review,
          // let alone moved. Admit it unpriced — the review shows "Valuation
          // unavailable" and the sweep moves it; it just contributes nothing
          // to the value totals. Capped, because an old wallet can carry
          // hundreds of airdropped spam mints and each is a sponsored
          // transaction; the ones with the largest balances first, which is
          // the best guess at "the ones the person actually owns".
          const stillUnpriced = unpricedMints
            .filter((mint) => !second.has(mint))
            .map((mint) => ({
              mint,
              raw: toRawUnits(
                tokensFromBatches.find(
                  (t) => t.network === SOLANA_NETWORK && t.tokenAddress === mint
                )?.tokenBalance ?? "0"
              ),
            }))
            .sort((a, b) => (a.raw < b.raw ? 1 : a.raw > b.raw ? -1 : 0))
            .slice(0, LEGACY_UNPRICED_SOLANA_MINTS);
          for (const { mint } of stillUnpriced) {
            const lower = mint.toLowerCase();
            buyableSolana.add(lower);
            if (!meme.has(lower)) meme.set(lower, { logo: null, priceUsd: null });
          }
        }
      }
      // Native coins that came back with a balance and no price get a second
      // opinion before anything values them.
      const unpricedNativeNetworks = tokensFromBatches
        .filter(
          (t) =>
            t.tokenAddress == null &&
            !t.tokenPrices?.some((p) => p.currency === "usd" && parseFloat(p.value) > 0)
        )
        .filter((t) => toRawUnits(t.tokenBalance) > 0n)
        .map((t) => NETWORK_ALIAS[t.network] ?? t.network);
      const nativePrices = await fetchNativePrices(unpricedNativeNetworks);
      const held = normalize(
        tokensFromBatches,
        rwa,
        registries.buyable,
        registries.meme,
        nativePrices
      );
      // Only baseline the chains the user actually has a wallet on.
      const networks = [...(evm ? evmNetworks : []), ...(includeSolana ? [SOLANA_NETWORK] : [])];
      const tokens = await withTrackedBaseline(held, networks);
      const totalUsd = tokens.reduce((sum, t) => sum + t.valueUsd, 0);
      return missing.length > 0 ? { totalUsd, tokens, missing } : { totalUsd, tokens };
    },
    // A snapshot missing a network the wallet lives on is a floor, not the
    // balance: keep it only long enough to answer the requests already in
    // flight, so the next poll reads the network again.
    (portfolio) =>
      portfolio.missing?.some((network) => HOT_NETWORKS.has(network))
        ? INCOMPLETE_CACHE_TTL_MS
        : PORTFOLIO_CACHE_TTL_MS,
    skipCache
  );
}
