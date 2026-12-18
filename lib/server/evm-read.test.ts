import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The read pool for portfolio balances: ZeroDev first, dRPC when ZeroDev
// cannot serve the chain or the method, with the failure remembered so the
// next read does not pay for the same answer. Verified against ZeroDev on
// 2026-09-07: four of our networks answer HTTP 400 "No API provider supports
// the requested chainId", others answer per-method "Method not found" or
// "not whitelisted" depending on where ZeroDev routes.

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const CALLS = [{ id: 1, method: "eth_getBalance", params: ["0xabc", "latest"] }];

function urlOf(call: unknown): string {
  const [input] = call as [RequestInfo | URL];
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

describe("readEvm provider order", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("ZERODEV_PROJECT_ID", "test-project-id-123");
    vi.stubEnv("ALCHEMY_API_KEY", "alchemy-key");
    vi.stubEnv("DRPC_API_KEY", "drpc-test-key");
    vi.stubGlobal("fetch", vi.fn());
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-07T12:00:00Z"));
  });

  // The Base node #527 put in front of the pool is out of the order
  // (2026-10-01): with it answering wrongly the portfolio read came back
  // empty, and the card showed $0.00 for a wallet with money in it. Reads go
  // ZeroDev then Alchemy, and the two variables are ignored even when set.
  it("ignores a configured Base node and reads from ZeroDev first", async () => {
    vi.stubEnv("BASE_READ_RPC_URL", "https://base.example/main/evm/8453");
    vi.stubEnv("BASE_READ_RPC_TOKEN", "private-token");
    vi.mocked(fetch).mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x10" }]));
    const { readEvm } = await import("./evm-read");

    const out = await readEvm("base-mainnet", 8453, CALLS);

    expect(out[0].result).toBe("0x10");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(urlOf(vi.mocked(fetch).mock.calls[0])).toContain("rpc.zerodev.app");
    expect(urlOf(vi.mocked(fetch).mock.calls[0])).not.toContain("base.example");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("answers from ZeroDev and never touches Alchemy", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x10" }]));
    const { readEvm } = await import("./evm-read");

    const out = await readEvm("base-mainnet", 8453, CALLS);

    expect(out[0].result).toBe("0x10");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(urlOf(vi.mocked(fetch).mock.calls[0])).toContain("rpc.zerodev.app");
    expect(urlOf(vi.mocked(fetch).mock.calls[0])).toContain("/chain/8453");
  });

  it("falls through to dRPC when ZeroDev has no provider for the chain, and skips ZeroDev next time", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        json(400, { error: "No API provider supports the requested chainId." })
      )
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x20" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x21" }]));
    const { readEvm } = await import("./evm-read");

    expect((await readEvm("berachain-mainnet", 80094, CALLS))[0].result).toBe("0x20");
    expect(urlOf(vi.mocked(fetch).mock.calls[1])).toContain("https://lb.drpc.live/berachain/");

    expect((await readEvm("berachain-mainnet", 80094, CALLS))[0].result).toBe("0x21");
    // Second read: no ZeroDev attempt.
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("lb.drpc.live/");
  });

  it("treats a method ZeroDev's provider does not serve the same way", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        json(200, [{ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } }])
      )
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x30" }]));
    const { readEvm } = await import("./evm-read");

    expect((await readEvm("monad-mainnet", 143, CALLS))[0].result).toBe("0x30");
    expect(urlOf(vi.mocked(fetch).mock.calls[1])).toContain("lb.drpc.live/monad-mainnet/");
  });

  it("backs ZeroDev off for a minute after a 429 and asks again afterwards", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(json(429, { error: "rate limited" }))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x40" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x41" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x42" }]));
    const { readEvm } = await import("./evm-read");

    await readEvm("base-mainnet", 8453, CALLS);
    await readEvm("arb-mainnet", 42161, CALLS); // inside the minute: dRPC directly
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("lb.drpc.live/arbitrum/");

    vi.setSystemTime(new Date("2026-09-07T12:01:01Z"));
    await readEvm("base-mainnet", 8453, CALLS);
    expect(urlOf(vi.mocked(fetch).mock.calls[3])).toContain("rpc.zerodev.app");
  });

  it("falls through once on a transport failure without remembering the chain", async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x50" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x51" }]));
    const { readEvm } = await import("./evm-read");

    expect((await readEvm("base-mainnet", 8453, CALLS))[0].result).toBe("0x50");
    vi.setSystemTime(new Date("2026-09-07T12:00:10Z"));
    await readEvm("base-mainnet", 8453, CALLS);
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("rpc.zerodev.app");
  });

  it("returns envelopes in call order whatever order the provider used", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      json(200, [
        { jsonrpc: "2.0", id: 2, result: "0xb" },
        { jsonrpc: "2.0", id: 1, result: "0xa" },
      ])
    );
    const { readEvm } = await import("./evm-read");
    const out = await readEvm("base-mainnet", 8453, [
      { id: 1, method: "eth_getBalance", params: [] },
      { id: 2, method: "eth_call", params: [] },
    ]);
    expect(out.map((e) => e.result)).toEqual(["0xa", "0xb"]);
  });

  // Audit: a transient 5xx on one chain must not send every other chain to
  // Alchemy; that costs 46 CU per network for the rest of the refresh.
  it("falls through once on a 5xx for that chain only", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(json(502, { error: "bad gateway" }))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x60" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x61" }]));
    const { readEvm } = await import("./evm-read");

    expect((await readEvm("base-mainnet", 8453, CALLS))[0].result).toBe("0x60");
    expect(urlOf(vi.mocked(fetch).mock.calls[1])).toContain("lb.drpc.live/base/");
    // Another chain, same instant: still ZeroDev.
    expect((await readEvm("arb-mainnet", 42161, CALLS))[0].result).toBe("0x61");
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("rpc.zerodev.app");
  });

  // Audit: only ZeroDev's own "no provider" answer means the chain is
  // unserved. A 400 for a malformed request of ours must not park the chain.
  it("does not remember a 400 that is not ZeroDev's no-provider answer", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(json(400, { error: "invalid request body" }))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x70" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x71" }]));
    const { readEvm } = await import("./evm-read");

    await readEvm("base-mainnet", 8453, CALLS);
    await readEvm("base-mainnet", 8453, CALLS);
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("rpc.zerodev.app");
  });

  // Seen live on Mythos: ZeroDev answers 400 "Could not find chain" rather
  // than "No API provider". Same meaning, same treatment, or every refresh
  // asks ZeroDev again before going to Alchemy.
  it("remembers ZeroDev's 'could not find chain' answer like 'no provider'", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(json(400, { error: "Could not find chain with id 42018" }))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x80" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x81" }]));
    const { readEvm } = await import("./evm-read");

    await readEvm("apechain-mainnet", 33139, CALLS);
    await readEvm("apechain-mainnet", 33139, CALLS);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("lb.drpc.live/apechain/");
  });

  // 2026-12-18: ZeroDev plan payment failed (402), dRPC account balance
  // exceeded (403), and every Alchemy key was at monthly capacity (429).
  // Reads must still reach a public node instead of returning an empty
  // portfolio that renders as $0.00.
  it("backs off ZeroDev and dRPC on quota errors and falls through to public RPC", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(json(402, { error: "Plan payment failed." }))
      .mockResolvedValueOnce(json(403, { error: { message: "User balance exceeded", code: 10 } }))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x99" }]))
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x9a" }]));
    const { readEvm } = await import("./evm-read");

    expect((await readEvm("base-mainnet", 8453, CALLS))[0].result).toBe("0x99");
    expect(urlOf(vi.mocked(fetch).mock.calls[2])).toContain("base-rpc.publicnode.com");

    // Both metered providers are in cooldown: the next read goes straight to
    // the public fallback instead of paying for the same 402/403 again.
    expect((await readEvm("eth-mainnet", 1, CALLS))[0].result).toBe("0x9a");
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(urlOf(vi.mocked(fetch).mock.calls[3])).toContain("ethereum-rpc.publicnode.com");
  });
});

describe("a dead pooled HTTP/2 connection", () => {
  // Node's fetch pools HTTP/2 sessions to ZeroDev. A session the far end has
  // already closed fails the NEXT request instantly with
  // ERR_HTTP2_INVALID_SESSION, which read as the upstream being down and sent
  // two reads in five to Alchemy instead. The request never left, so replaying
  // it is free.
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("ZERODEV_PROJECT_ID", "test-project-id-123");
    vi.stubEnv("ALCHEMY_API_KEY", "alchemy-key");
    vi.stubEnv("DRPC_API_KEY", "drpc-test-key");
    vi.stubGlobal("fetch", vi.fn());
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-07T12:00:00Z"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function deadSession(): Error {
    const cause = Object.assign(new Error("The session has been destroyed"), {
      code: "ERR_HTTP2_INVALID_SESSION",
    });
    return Object.assign(new TypeError("fetch failed"), { cause });
  }

  it("retries once and stays on ZeroDev instead of falling through to Alchemy", async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(deadSession())
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x10" }]));

    const { readEvm } = await import("./evm-read");
    await readEvm("base-mainnet", 8453, CALLS);

    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    // Both went to ZeroDev: this is the retry, not a provider switch.
    for (const call of calls) expect(urlOf(call)).toContain("rpc.zerodev.app");
  });

  it("does not retry a timeout — that request may well have been served", async () => {
    vi.mocked(fetch)
      .mockRejectedValueOnce(
        Object.assign(new Error("The operation was aborted"), { name: "TimeoutError" })
      )
      .mockResolvedValueOnce(json(200, [{ jsonrpc: "2.0", id: 1, result: "0x10" }]));

    const { readEvm } = await import("./evm-read");
    await readEvm("base-mainnet", 8453, CALLS);

    const zeroDev = vi.mocked(fetch).mock.calls.filter((c) => urlOf(c).includes("rpc.zerodev.app"));
    expect(zeroDev).toHaveLength(1);
  });
});
