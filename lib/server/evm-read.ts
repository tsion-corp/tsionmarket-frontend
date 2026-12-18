import "server-only";
import { zeroDevRpcUrl } from "@/lib/server/zerodev";
import { drpcUrl } from "@/lib/server/drpc";

/**
 * Standard JSON-RPC reads through the read pool: ZeroDev first, dRPC
 * when ZeroDev cannot serve the chain or the method.
 *
 * Probed on 2026-09-07 with the project in use: ZeroDev answers plain reads
 * on 24 of our 28 networks and HTTP 400 "No API provider supports the
 * requested chainId" on the other four; per method it may answer "Method not
 * found" or "not whitelisted" depending on which provider it routed to. A
 * chain or method it cannot serve is remembered for a cooldown, so the next
 * read goes straight to dRPC instead of paying for the same refusal; a
 * 429 backs the whole provider off for a minute; any other failure falls
 * through for this one call. Nothing is ever retried against the same
 * provider. See ADR-2026-09-07-portfolio-balances-via-multicall.
 */

export interface RpcCall {
  id?: number | string;
  method: string;
  params?: unknown;
}

export interface RpcEnvelope {
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string };
}

const ZERODEV_TIMEOUT_MS = 8_000;
const DRPC_TIMEOUT_MS = 12_000;
const PUBLIC_RPC_TIMEOUT_MS = 8_000;
export const UNSUPPORTED_COOLDOWN_MS = 10 * 60_000;
export const RATE_LIMIT_BACKOFF_MS = 60_000;
export const QUOTA_BACKOFF_MS = 60_000;
const FAILURE_BACKOFF_MS = 2_000;

// Per chain: ZeroDev has no provider, or its provider lacks a method we need.
const zeroDevSkipUntil = new Map<number, number>();
// Whole provider: rate limited, plan lapsed or account quota spent.
let zeroDevBackoffUntil = 0;
let drpcBackoffUntil = 0;

// Public endpoints are the last resort, used only when both metered providers
// fail. They keep basic reads (native balances, Multicall3 allowance checks)
// available during an outage instead of returning an empty portfolio that the
// UI renders as $0.00. Base has the official endpoint plus two public nodes.
export const PUBLIC_RPC_FALLBACKS: Readonly<Record<string, readonly string[]>> = {
  "base-mainnet": [
    "https://base-rpc.publicnode.com",
    "https://mainnet.base.org",
    "https://1rpc.io/base",
  ],
  "eth-mainnet": ["https://ethereum-rpc.publicnode.com", "https://1rpc.io/eth"],
  "arb-mainnet": ["https://arbitrum-one-rpc.publicnode.com", "https://1rpc.io/arb"],
  "opt-mainnet": ["https://optimism-rpc.publicnode.com", "https://1rpc.io/op"],
  "polygon-mainnet": ["https://polygon-bor-rpc.publicnode.com", "https://1rpc.io/matic"],
  "bnb-mainnet": ["https://bsc-rpc.publicnode.com", "https://1rpc.io/bnb"],
  "avax-mainnet": ["https://avalanche-c-chain-rpc.publicnode.com"],
  "gnosis-mainnet": ["https://gnosis-rpc.publicnode.com"],
  "celo-mainnet": ["https://celo-rpc.publicnode.com"],
  "berachain-mainnet": ["https://berachain-rpc.publicnode.com"],
  "unichain-mainnet": ["https://unichain-rpc.publicnode.com"],
  "soneium-mainnet": ["https://soneium-rpc.publicnode.com"],
  "ink-mainnet": ["https://ink-rpc.publicnode.com"],
  "worldchain-mainnet": ["https://worldchain-mainnet.g.alchemy.com/public"],
};

const NOT_SERVED = /method not found|does not exist|not whitelisted|not supported/i;
// ZeroDev's own answers for a chain it does not serve, as seen live:
// "No API provider supports the requested chainId" and "Could not find chain".
const NO_PROVIDER = /no api provider|could not find chain/i;

function toBatch(calls: RpcCall[]) {
  return calls.map((call, index) => ({
    jsonrpc: "2.0",
    id: call.id ?? index + 1,
    method: call.method,
    params: call.params ?? [],
  }));
}

function inCallOrder(payload: unknown, batch: { id: number | string }[]): RpcEnvelope[] {
  const envelopes = (Array.isArray(payload) ? payload : [payload]) as RpcEnvelope[];
  const byId = new Map(envelopes.map((e) => [String(e.id), e]));
  return batch.map(
    (call) =>
      byId.get(String(call.id)) ?? {
        id: call.id,
        error: { code: -32603, message: "No answer for this call in the provider's response" },
      }
  );
}

function unservedError(envelopes: RpcEnvelope[]): RpcEnvelope["error"] | null {
  for (const envelope of envelopes) {
    const error = envelope.error;
    if (!error) continue;
    if (error.code === -32601 || NOT_SERVED.test(error.message ?? "")) return error;
  }
  return null;
}

/**
 * A connection that died between requests, rather than a request that failed.
 *
 * Node's fetch pools HTTP/2 sessions and ZeroDev's RPC serves over HTTP/2. When
 * the far end closes an idle session (GOAWAY, idle timeout) the pooled session
 * is destroyed, but the next request still reaches for it and fails at once
 * with ERR_HTTP2_INVALID_SESSION — "The session has been destroyed". Measured
 * on a dev session before this retry: 36 of 87 reads returned 502 while the
 * upstream was perfectly healthy and only the socket was stale.
 *
 * Safe to retry precisely because the request never left: nothing was sent, so
 * nothing can have been applied twice. Deliberately narrow — a timeout, or any
 * answer the upstream actually gave, is not this and is not retried.
 */
function isDeadConnection(error: unknown): boolean {
  const seen = new Set<unknown>();
  for (let e: unknown = error; e && !seen.has(e); e = (e as { cause?: unknown }).cause) {
    seen.add(e);
    const code = (e as { code?: string }).code;
    if (
      code === "ERR_HTTP2_INVALID_SESSION" ||
      code === "ERR_HTTP2_GOAWAY_SESSION" ||
      code === "ECONNRESET" ||
      code === "EPIPE" ||
      code === "UND_ERR_SOCKET"
    ) {
      return true;
    }
  }
  return false;
}

async function fromZeroDev(
  chainId: number,
  batch: ReturnType<typeof toBatch>
): Promise<RpcEnvelope[] | null> {
  const url = zeroDevRpcUrl(chainId);
  const now = Date.now();
  if (!url || zeroDevBackoffUntil > now || (zeroDevSkipUntil.get(chainId) ?? 0) > now) return null;

  const send = (): Promise<Response> =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(ZERODEV_TIMEOUT_MS),
      cache: "no-store",
    });

  let response: Response;
  try {
    // One retry, and only for a dead pooled connection. These are reads, so
    // replaying one costs a round trip and nothing else.
    try {
      response = await send();
    } catch (error) {
      if (!isDeadConnection(error)) throw error;
      response = await send();
    }
  } catch (error) {
    console.warn(`evm-read: ZeroDev unreachable for chain ${chainId}; using dRPC`, error);
    return null;
  }

  if (response.status === 429) {
    zeroDevBackoffUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
    console.warn(`evm-read: ZeroDev rate limited; dRPC for ${RATE_LIMIT_BACKOFF_MS / 1000}s`);
    return null;
  }
  if (response.status === 402 || response.status === 403 || response.status === 401) {
    // Plan lapsed or credentials rejected: every chain will get the same
    // answer, so stop paying for one failed request per chain per refresh.
    zeroDevBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
    console.warn(
      `evm-read: ZeroDev answered ${response.status} (plan/account); backing off for ${QUOTA_BACKOFF_MS / 1000}s`
    );
    return null;
  }
  if (!response.ok) {
    const body = (await response.text()).slice(0, 200);
    if (response.status === 400 && NO_PROVIDER.test(body)) {
      // ZeroDev's own answer for a chain it has no provider for. Anything
      // else is either transient or a request of ours, and neither should
      // park the chain, let alone the provider: fall through for this call.
      zeroDevSkipUntil.set(chainId, Date.now() + UNSUPPORTED_COOLDOWN_MS);
      console.warn(`evm-read: ZeroDev does not serve chain ${chainId}; dRPC for 10 min`);
    } else {
      if (response.status >= 500) zeroDevSkipUntil.set(chainId, Date.now() + FAILURE_BACKOFF_MS);
      console.warn(
        `evm-read: ZeroDev answered ${response.status} for chain ${chainId} (${body}); using dRPC`
      );
    }
    return null;
  }

  const payload: unknown = await response.json();
  if (
    !Array.isArray(payload) &&
    !(payload && typeof payload === "object" && "jsonrpc" in payload)
  ) {
    console.warn(
      `evm-read: ZeroDev answered a non-JSON-RPC body for chain ${chainId} (${JSON.stringify(payload).slice(0, 200)}); using dRPC`
    );
    return null;
  }
  const envelopes = inCallOrder(payload, batch);
  const unserved = unservedError(envelopes);
  if (unserved) {
    zeroDevSkipUntil.set(chainId, Date.now() + UNSUPPORTED_COOLDOWN_MS);
    console.warn(
      `evm-read: ZeroDev's provider for chain ${chainId} lacks a method (${unserved.message}); dRPC for 10 min`
    );
    return null;
  }
  return envelopes;
}

async function fromDrpc(
  network: string,
  batch: ReturnType<typeof toBatch>
): Promise<RpcEnvelope[] | null> {
  if (drpcBackoffUntil > Date.now()) return null;
  const url = drpcUrl(network);
  if (!url) return null;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(DRPC_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    console.warn(`evm-read: dRPC unreachable for ${network}; trying public RPC`, error);
    return null;
  }
  if (!response.ok) {
    if (
      response.status === 401 ||
      response.status === 402 ||
      response.status === 403 ||
      response.status === 429
    ) {
      drpcBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
      console.warn(
        `evm-read: dRPC answered ${response.status} for ${network}; backing off for ${QUOTA_BACKOFF_MS / 1000}s`
      );
    } else {
      console.warn(`evm-read: dRPC answered ${response.status} for ${network}; trying public RPC`);
    }
    return null;
  }
  try {
    const payload: unknown = await response.json();
    if (
      !Array.isArray(payload) &&
      !(payload && typeof payload === "object" && "jsonrpc" in payload)
    ) {
      console.warn(`evm-read: dRPC returned a non-JSON-RPC body for ${network}; trying public RPC`);
      return null;
    }
    return inCallOrder(payload, batch);
  } catch (error) {
    console.warn(`evm-read: dRPC response unreadable for ${network}; trying public RPC`, error);
    return null;
  }
}

async function fromPublic(
  network: string,
  batch: ReturnType<typeof toBatch>
): Promise<RpcEnvelope[] | null> {
  const urls = PUBLIC_RPC_FALLBACKS[network];
  if (!urls?.length) return null;
  let lastError: unknown = null;
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(PUBLIC_RPC_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!response.ok) {
        lastError = new Error(`${url} answered ${response.status}`);
        continue;
      }
      const payload: unknown = await response.json();
      if (
        !Array.isArray(payload) &&
        !(payload && typeof payload === "object" && "jsonrpc" in payload)
      ) {
        lastError = new Error(`${url} returned a non-JSON-RPC body`);
        continue;
      }
      return inCallOrder(payload, batch);
    } catch (error) {
      lastError = error;
    }
  }
  console.warn(`evm-read: all public RPC fallbacks failed for ${network}`, lastError);
  return null;
}

/** Envelopes in the order of `calls`, whichever provider answered. */
export async function readEvm(
  network: string,
  chainId: number,
  calls: RpcCall[]
): Promise<RpcEnvelope[]> {
  const batch = toBatch(calls);
  const zeroDev = await fromZeroDev(chainId, batch);
  if (zeroDev) return zeroDev;

  const drpc = await fromDrpc(network, batch);
  if (drpc) return drpc;

  const publicRpc = await fromPublic(network, batch);
  if (publicRpc) return publicRpc;

  throw new Error(`No read provider can serve ${network}`);
}

/** Test seam: the module keeps process-wide provider state. */
export function resetEvmReadState(): void {
  zeroDevSkipUntil.clear();
  zeroDevBackoffUntil = 0;
  drpcBackoffUntil = 0;
}
