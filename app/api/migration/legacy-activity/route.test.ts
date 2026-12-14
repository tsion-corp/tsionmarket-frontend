import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const verifyRequest = vi.fn();
const fetchActivity = vi.fn();
const forwardMigration = vi.fn();

vi.mock("@/lib/server/auth", () => ({
  verifyRequest: () => verifyRequest(),
  extractAccessToken: () => "clerk-token",
}));
vi.mock("@/lib/server/activity", () => ({
  fetchActivity: (...args: unknown[]) => fetchActivity(...args),
}));
vi.mock("@/lib/server/migration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/migration")>();
  return {
    ...actual,
    migrationServiceEnabled: () => true,
    forwardMigration: (...args: unknown[]) => forwardMigration(...args),
  };
});

const OLD = "0x7bd20000000000000000000000000000000043ba";
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function request(method: "GET" | "POST") {
  return new NextRequest("http://localhost:3000/api/migration/legacy-activity", {
    method,
    headers: { authorization: "Bearer decane" },
  });
}

/*
  The old wallet's history is read once and kept under the new account. The
  addresses come from the service's record of the link, never from the
  client, and an incomplete sweep is never stored as if it were the whole.
*/
describe("POST /api/migration/legacy-activity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyRequest.mockResolvedValue({ provider: "decane", sub: "user" });
  });

  it("sweeps the linked old wallet and stores it, tagged as the old account", async () => {
    forwardMigration.mockImplementation(async (path: string) =>
      path === "/status"
        ? json(200, { success: true, data: { linked: true, legacy: { evm: OLD, solana: null } } })
        : json(200, { success: true, data: { saved: 1 } })
    );
    fetchActivity.mockResolvedValue({
      items: [{ id: "a", hash: "0x1", network: "base-mainnet", timestamp: 1 }],
      unavailable: [],
    });

    const { POST } = await import("./route");
    const res = await POST(request("POST"));

    expect(res.status).toBe(200);
    expect(fetchActivity).toHaveBeenCalledWith(OLD, undefined, 200);
    const save = forwardMigration.mock.calls.find(([path]) => path === "/legacy-activity");
    expect(save?.[1]).toMatchObject({ method: "POST" });
    expect(JSON.parse((save?.[1] as { body: string }).body)).toEqual({
      items: [{ id: "a", hash: "0x1", network: "base-mainnet", timestamp: 1, legacy: true }],
    });
  });

  it("refuses before the link exists", async () => {
    forwardMigration.mockResolvedValue(
      json(200, { success: true, data: { linked: false, legacy: null } })
    );
    const { POST } = await import("./route");
    const res = await POST(request("POST"));
    expect(res.status).toBe(409);
    expect(fetchActivity).not.toHaveBeenCalled();
  });

  it("never stores a sweep with a hole in it", async () => {
    forwardMigration.mockResolvedValue(
      json(200, { success: true, data: { linked: true, legacy: { evm: OLD, solana: null } } })
    );
    fetchActivity.mockResolvedValue({ items: [], unavailable: ["base-mainnet"] });
    const { POST } = await import("./route");
    const res = await POST(request("POST"));
    expect(res.status).toBe(503);
    expect(forwardMigration).not.toHaveBeenCalledWith("/legacy-activity", expect.anything());
  });

  it("has nothing to keep for an old account without a wallet", async () => {
    forwardMigration.mockResolvedValue(
      json(200, { success: true, data: { linked: true, legacy: { evm: null, solana: null } } })
    );
    const { POST } = await import("./route");
    const res = await POST(request("POST"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: { saved: 0 } });
    expect(fetchActivity).not.toHaveBeenCalled();
  });

  it("refuses an unauthenticated caller", async () => {
    verifyRequest.mockResolvedValue(null);
    const { POST } = await import("./route");
    expect((await POST(request("POST"))).status).toBe(401);
  });

  it("takes no snapshot for a Clerk session, which has no Decane link record", async () => {
    verifyRequest.mockResolvedValue({ provider: "clerk", sub: "user" });
    const { POST } = await import("./route");
    const res = await POST(request("POST"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: { saved: 0 } });
    expect(forwardMigration).not.toHaveBeenCalled();
    expect(fetchActivity).not.toHaveBeenCalled();
  });
});

describe("GET /api/migration/legacy-activity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    verifyRequest.mockResolvedValue({ provider: "decane", sub: "user" });
  });

  it("hands back the stored snapshot for a Decane session", async () => {
    forwardMigration.mockResolvedValue(json(200, { success: true, data: { items: [] } }));
    const { GET } = await import("./route");
    const res = await GET(request("GET"));
    expect(res.status).toBe(200);
    expect(forwardMigration).toHaveBeenCalledWith("/legacy-activity", {
      method: "GET",
      headers: { authorization: "Bearer decane" },
    });
  });

  it("sweeps the old wallets the Clerk link recorded and tags the rows legacy", async () => {
    verifyRequest.mockResolvedValue({ provider: "clerk", sub: "user" });
    forwardMigration.mockImplementation(async (path: string) =>
      path === "/legacy-activity"
        ? json(200, { success: true, data: null })
        : json(200, {
            success: true,
            data: { linked: true, legacy: { evm: OLD, solana: null } },
          })
    );
    fetchActivity.mockResolvedValue({
      items: [
        {
          id: "a",
          hash: "0x1",
          network: "base-mainnet",
          direction: "out",
          symbol: "ETH",
          amount: 1,
          timestamp: 1,
          counterparty: null,
          logo: null,
        },
      ],
      unavailable: [],
    });

    const { GET } = await import("./route");
    const res = await GET(request("GET"));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      success: true,
      data: {
        items: [
          {
            id: "a",
            hash: "0x1",
            network: "base-mainnet",
            direction: "out",
            symbol: "ETH",
            amount: 1,
            timestamp: 1,
            counterparty: null,
            logo: null,
            legacy: true,
          },
        ],
        capturedAt: expect.any(String),
      },
    });
    expect(forwardMigration).toHaveBeenCalledWith("/clerk/status", {
      method: "GET",
      headers: { authorization: "Bearer clerk-token" },
    });
    expect(fetchActivity).toHaveBeenCalledWith(OLD, undefined, 200);
  });

  it("answers none when the Clerk link has no old wallet", async () => {
    verifyRequest.mockResolvedValue({ provider: "clerk", sub: "user" });
    forwardMigration.mockImplementation(async (path: string) =>
      path === "/legacy-activity"
        ? json(200, { success: true, data: null })
        : json(200, { success: true, data: { linked: true, legacy: { evm: null, solana: null } } })
    );
    const { GET } = await import("./route");
    const res = await GET(request("GET"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: null });
    expect(fetchActivity).not.toHaveBeenCalled();
  });

  it("prefers the snapshot already kept under the Clerk account", async () => {
    verifyRequest.mockResolvedValue({ provider: "clerk", sub: "user" });
    const stored = {
      items: [
        {
          id: "a",
          hash: "0x1",
          network: "base-mainnet",
          direction: "out",
          symbol: "ETH",
          amount: 1,
          timestamp: 1,
          counterparty: null,
          logo: null,
          legacy: true,
        },
      ],
      capturedAt: "2026-12-01T00:00:00.000Z",
    };
    forwardMigration.mockResolvedValue(json(200, { success: true, data: stored }));

    const { GET } = await import("./route");
    const res = await GET(request("GET"));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, data: stored });
    expect(fetchActivity).not.toHaveBeenCalled();
    expect(forwardMigration).toHaveBeenCalledTimes(1);
  });
});
