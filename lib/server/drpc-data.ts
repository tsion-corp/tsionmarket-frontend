import "server-only";

import { cached } from "@/lib/server/response-cache";
import { solanaRpcUpstreams } from "@/lib/server/solana-rpc-upstreams";

// dRPC's Data ("lambda") API is the indexed portfolio read: it returns every
// token a wallet holds on a chain, with decimals, a USD price and an icon, in
// one call. Nothing else we call is indexed — the standard JSON-RPC nodes
// (lib/server/drpc.ts) answer balances for contracts we already name, never
// "what does this wallet hold".
//
// This is the replacement for Alchemy's Portfolio and Prices APIs, which are
// metered per compute unit and, once the app's monthly capacity is spent,
// answer 429 to every caller. dRPC's Data API is metered in its own credits.
//
// Shapes verified live on 2026-12-05:
//   EVM:   GET /lambda/v2/wallets/{address}/balances   (cross-chain, or one
//          chain with ?chain_id=...)
//   Solana: GET /{chain}/{key}/lambda/v1/wallets/{address}/balances
// Every row is `{ chain_id, asset_type, value_usd, attributes: { token_symbol,
// contract_address?, decimals, amount_string, price_usd, icon_url? } }`. A
// native coin row carries no `contract_address`.
//
// Every function here returns null when the key is unset or the upstream is
// down, so a caller keeps its own fallback rather than losing the read.

const TIMEOUT_MS = 15_000;
const NATIVE_TTL_MS = 5 * 60_000;

/**
 * Alchemy-style network id (used across the app) to dRPC's Data API chain
 * segment. Kept separate from DRPC_NETWORKS: the Data API serves 35+ EVM chains
 * plus Solana, and its own names are what the wallet endpoints take. A chain
 * absent here is served by the cross-chain EVM endpoint anyway.
 */
export const DRPC_LAMBDA_CHAINS: Readonly<Record<string, string>> = {
  "eth-mainnet": "ethereum",
  "base-mainnet": "base",
  "arb-mainnet": "arbitrum",
  "opt-mainnet": "optimism",
  "polygon-mainnet": "polygon",
  "bnb-mainnet": "bsc",
  "avax-mainnet": "avax",
  "gnosis-mainnet": "gnosis",
  "linea-mainnet": "linea",
  "scroll-mainnet": "scroll",
  "zksync-mainnet": "zksync",
  "blast-mainnet": "blast",
  "zora-mainnet": "zora",
  "celo-mainnet": "celo",
  "soneium-mainnet": "soneium",
  "unichain-mainnet": "unichain",
  "worldchain-mainnet": "worldchain",
  "ink-mainnet": "ink",
  "apechain-mainnet": "apechain",
  "berachain-mainnet": "berachain",
  "hyperliquid-mainnet": "hyperliquid",
  "abstract-mainnet": "abstract",
  "monad-mainnet": "monad",
  "robinhood-mainnet": "robinhood",
  "solana-mainnet": "solana",
};

export function lambdaChain(network: string): string | null {
  return DRPC_LAMBDA_CHAINS[network] ?? null;
}

/** One token a wallet holds, already reduced to the primitives the app uses. */
export interface LambdaHolding {
  /** Alchemy-style network id (the app's), not dRPC's `chain_id`. */
  network: string;
  contractAddress: string | null;
  symbol: string | null;
  name: string | null;
  decimals: number;
  /** Balance in the token's smallest unit, as a decimal string (matching the rest of the app). */
  amountRaw: string;
  priceUsd: number;
  iconUrl: string | null;
}

interface LambdaAsset {
  chain_id?: string;
  asset_type?: string;
  attributes?: {
    token_symbol?: string | null;
    token_name?: string | null;
    contract_address?: string | null;
    decimals?: number | string | null;
    amount_string?: string | null;
    price_usd?: number | null;
    icon_url?: string | null;
  } | null;
}

interface LambdaBalances {
  data?: {
    assets?: LambdaAsset[];
    /** True when a source failed or a chain is unresolved; the read is a floor. */
    data_incomplete?: boolean;
  };
}

function apiKey(): string | null {
  const key = process.env.DRPC_API_KEY?.trim();
  return key ? key : null;
}

function reverseChains(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [network, chain] of Object.entries(DRPC_LAMBDA_CHAINS)) {
    out.set(chain, network);
  }
  return out;
}

function decode(asset: LambdaAsset, reverse: Map<string, string>): LambdaHolding | null {
  // DeFi positions (asset_type "lp", "staking", ...) are not tokens this app
  // can send, so they are dropped: a held token must be movable to be swept.
  if (asset.asset_type && asset.asset_type !== "token") return null;
  const attrs = asset.attributes;
  if (!attrs) return null;
  const network = asset.chain_id ? reverse.get(asset.chain_id) : undefined;
  if (!network) return null;
  const raw = attrs.amount_string;
  if (typeof raw !== "string" || raw.length === 0) return null;
  const decimals =
    typeof attrs.decimals === "number"
      ? attrs.decimals
      : typeof attrs.decimals === "string"
        ? Number.parseInt(attrs.decimals, 10)
        : 18;
  const price = attrs.price_usd;
  return {
    network,
    contractAddress: attrs.contract_address ? attrs.contract_address.toLowerCase() : null,
    symbol: attrs.token_symbol || null,
    name: attrs.token_name || null,
    decimals: Number.isFinite(decimals) ? decimals : 18,
    amountRaw: raw,
    priceUsd: typeof price === "number" && Number.isFinite(price) && price > 0 ? price : 0,
    iconUrl: attrs.icon_url || null,
  };
}

async function get(url: string): Promise<LambdaBalances | null> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) {
    // dRPC answers 4xx with a plain-text body, so it is not JSON to parse.
    const body = await res.text().catch(() => "");
    throw new Error(`dRPC Data API ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as LambdaBalances;
}

// How many chains are read at once. Each chain is its own upstream call, so a
// portfolio never turns into 28 simultaneous requests to one provider.
const EVM_CONCURRENCY = 6;

/**
 * Every token an EVM wallet holds on the given networks.
 *
 * The cross-chain endpoint (`/lambda/.../v2/wallets/{address}/balances`)
 * returned ONLY the chain with holdings when probed live on 2026-12-05, and
 * `data_incomplete` does not tell a caller WHICH chains it could not read.
 * It also has no declared result cap, whereas a full-portfolio read can hold
 * hundreds of spam tokens. The per-chain endpoint changes no state and is
 * cheap (3,674 CU for tokens only), so each chain is read on its own — the
 * reading is complete per chain and a chain that fails is named.
 *
 * Chains the Data API does not index are simply absent from the result (they
 * are not an error: `lambdaChain` returns null and they are skipped).
 */
export async function evmHoldings(
  address: string,
  networks: readonly string[]
): Promise<{ holdings: LambdaHolding[]; missing: string[] } | null> {
  const key = apiKey();
  if (!key) return null;
  const reverse = reverseChains();
  const chainOf = networks
    .map((network) => ({ network, chain: lambdaChain(network) }))
    .filter((entry): entry is { network: string; chain: string } => entry.chain !== null);

  // Native balances are a standard JSON-RPC read and are exact, so the Data
  // API's portfolio endpoint (which would not show a native-only wallet at
  // all) is not the right source for them. Chains whose native balance is
  // already visible only need their tokens.
  const natives = await nativeBalances(address, chainOf);
  const funded = new Set(natives.filter((h) => h.amountRaw !== "0").map((h) => h.network));

  const holdings: LambdaHolding[] = [...natives];
  const missing: string[] = [];
  // Heaviest first: a funded chain is the one a person actually uses, so its
  // balances should not wait behind chains they never touched.
  const ordered = [...chainOf].sort(
    (a, b) => (funded.has(b.network) ? 1 : 0) - (funded.has(a.network) ? 1 : 0)
  );
  for (let i = 0; i < ordered.length; i += EVM_CONCURRENCY) {
    const batch = ordered.slice(i, i + EVM_CONCURRENCY);
    const answers = await Promise.allSettled(
      batch.map(({ chain }) =>
        get(
          `https://lb.drpc.live/${chain}/${key}/lambda/v2/wallets/${address}/balances?asset_type=TOKEN`
        )
      )
    );
    answers.forEach((answer, index) => {
      const { network } = batch[index]!;
      if (answer.status === "rejected") {
        console.error(`dRPC Data API read failed for ${network}`, answer.reason);
        missing.push(network);
        return;
      }
      // A partial answer is a floor, not the balance: name the chain so the
      // caller can shorten its cache and retry it, exactly as before.
      if (answer.value?.data?.data_incomplete === true) missing.push(network);
      for (const asset of answer.value?.data?.assets ?? []) {
        const holding = decode(asset, reverse);
        if (holding && holding.network === network) holdings.push(holding);
      }
    });
  }
  return { holdings, missing };
}

/**
 * Native gas balances through the standard JSON-RPC node
 * (`https://lb.drpc.live/<chain>/<key>`, the route lib/server/drpc.ts uses),
 * one call per chain (a dRPC node answers for its own chain only). A chain
 * whose read fails is absent from the result, never an error: it is gas, not
 * holdings, and the portfolio baseline supplies a zero row for it.
 */
async function nativeBalances(
  address: string,
  chains: readonly { network: string; chain: string }[]
): Promise<LambdaHolding[]> {
  const key = apiKey();
  if (!key || chains.length === 0) return [];
  const answers = await Promise.allSettled(
    chains.map(async ({ network, chain }) => {
      const res = await fetch(`https://lb.drpc.live/${chain}/${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getBalance",
          params: [address, "latest"],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`dRPC ${chain} answered ${res.status}`);
      const payload = (await res.json()) as { result?: string };
      if (typeof payload.result !== "string") throw new Error(`dRPC ${chain} returned no balance`);
      const holding: LambdaHolding = {
        network,
        contractAddress: null,
        symbol: null,
        name: null,
        // Every chain's native coin is 18 decimals (ETH, POL, BNB, …): a
        // balance read needs no rounding, and the normaliser fills the
        // symbol, name and decimals from NATIVE_TOKEN.
        decimals: 18,
        amountRaw: BigInt(payload.result).toString(),
        priceUsd: 0,
        iconUrl: null,
      };
      return holding;
    })
  );
  return answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
}

const SOLANA_TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SOLANA_TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

interface SolanaTokenAccounts {
  value?: {
    account?: {
      data?: {
        parsed?: {
          info?: {
            mint?: string;
            tokenAmount?: { amount?: string; decimals?: number };
          };
        };
      };
    };
  }[];
}

async function solanaRpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Solana RPC answered ${res.status}`);
  const payload = (await res.json()) as { result?: T; error?: { message?: string } };
  if (payload.error) throw new Error(payload.error.message ?? "Solana RPC error");
  if (payload.result === undefined) throw new Error(`Solana RPC returned no ${method} result`);
  return payload.result;
}

// Standard-RPC fallback for Solana holdings when the metered Data API cannot
// answer. Helius is already the primary standard-RPC upstream and supports
// jsonParsed token accounts, so the wallet's SOL and SPL balances survive an
// indexed-provider outage. The allowlist and pricing below still decide what
// is shown, exactly as with the Data API rows.
async function solanaRpcHoldings(address: string): Promise<LambdaHolding[]> {
  let lastError: unknown = null;
  for (const url of solanaRpcUpstreams()) {
    try {
      const [native, spl, token2022] = await Promise.all([
        solanaRpc<{ value?: number }>(url, "getBalance", [address, { commitment: "confirmed" }]),
        solanaRpc<SolanaTokenAccounts>(url, "getTokenAccountsByOwner", [
          address,
          { programId: SOLANA_TOKEN_PROGRAM_ID },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ]),
        solanaRpc<SolanaTokenAccounts>(url, "getTokenAccountsByOwner", [
          address,
          { programId: SOLANA_TOKEN_2022_PROGRAM_ID },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ]).catch(() => ({ value: [] })),
      ]);
      const holdings: LambdaHolding[] = [];
      if (typeof native.value === "number" && Number.isFinite(native.value) && native.value >= 0) {
        holdings.push({
          network: "solana-mainnet",
          contractAddress: null,
          symbol: null,
          name: null,
          decimals: 9,
          amountRaw: BigInt(native.value).toString(),
          priceUsd: 0,
          iconUrl: null,
        });
      }
      const totals = new Map<string, { amount: bigint; decimals: number }>();
      for (const accounts of [spl, token2022]) {
        for (const tokenAccount of accounts.value ?? []) {
          const info = tokenAccount.account?.data?.parsed?.info;
          const mint = info?.mint?.toLowerCase();
          const raw = info?.tokenAmount?.amount;
          const decimals = info?.tokenAmount?.decimals;
          if (!mint || typeof raw !== "string" || !/^\d+$/.test(raw)) continue;
          const current = totals.get(mint);
          const amount = (current?.amount ?? 0n) + BigInt(raw);
          totals.set(mint, {
            amount,
            decimals:
              typeof decimals === "number" && Number.isFinite(decimals)
                ? decimals
                : (current?.decimals ?? 0),
          });
        }
      }
      for (const [mint, { amount, decimals }] of totals) {
        if (amount <= 0n) continue;
        holdings.push({
          network: "solana-mainnet",
          contractAddress: mint,
          symbol: null,
          name: null,
          decimals,
          amountRaw: amount.toString(),
          priceUsd: 0,
          iconUrl: null,
        });
      }
      return holdings;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("No Solana RPC upstream available");
}

/** The same read for a Solana wallet (dRPC's Data API serves it at v1). */
export async function solanaHoldings(address: string): Promise<LambdaHolding[] | null> {
  const key = apiKey();
  if (!key) return null;
  const url = `https://lb.drpc.live/solana/${key}/lambda/v1/wallets/${address}/balances?asset_type=TOKEN`;
  let body: LambdaBalances | null = null;
  try {
    body = await get(url);
  } catch (error) {
    console.warn("dRPC Data API Solana read failed; trying standard Solana RPC", error);
  }
  if (body) {
    const reverse = reverseChains();
    const holdings: LambdaHolding[] = [];
    for (const asset of body.data?.assets ?? []) {
      const holding = decode(asset, reverse);
      if (holding && holding.network === "solana-mainnet") holdings.push(holding);
    }
    return holdings;
  }
  return solanaRpcHoldings(address);
}

/**
 * USD price per token the operator's treasury wallet holds on one network,
 * keyed by lowercased contract (null address key "native").
 *
 * The Data API returns prices inside a wallet read; it has no "price of
 * contract X, whoever holds it" endpoint. Reading a wallet that holds the
 * assets whose prices are wanted is therefore the only way to get this feed,
 * so it is opt-in: with DRPC_LAMBDA_PRICE_WALLET unset this returns null and
 * every caller keeps its non-dRPC fallback. Cached, because a wallet read is
 * far costlier than one price lookup.
 */
export async function walletPriceFeed(network: string): Promise<Map<string, number> | null> {
  const wallet = process.env.DRPC_LAMBDA_PRICE_WALLET?.trim();
  const key = apiKey();
  const chain = lambdaChain(network);
  if (!wallet || !key || !chain) return null;
  const cacheKey = `lambda-price:${network}:${wallet.toLowerCase()}`;
  return cached(
    cacheKey,
    async () => {
      const body = await get(
        `https://lb.drpc.live/${chain}/${key}/lambda/v2/wallets/${wallet}/balances?asset_type=TOKEN`
      );
      const reverse = reverseChains();
      const prices = new Map<string, number>();
      for (const asset of body?.data?.assets ?? []) {
        const holding = decode(asset, reverse);
        if (!holding || holding.network !== network || holding.priceUsd <= 0) continue;
        prices.set(holding.contractAddress ?? "native", holding.priceUsd);
      }
      return prices;
    },
    NATIVE_TTL_MS
  ).catch(() => null);
}

/** The token icon from a wallet read (the Data API carries one per token). */
export function iconFor(
  holdings: readonly LambdaHolding[],
  network: string,
  address: string
): string | null {
  const lower = address.toLowerCase();
  return (
    holdings.find((h) => h.network === network && h.contractAddress === lower)?.iconUrl ?? null
  );
}
