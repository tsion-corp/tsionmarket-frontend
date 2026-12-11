import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  fetch: vi.fn(),
  peekDecaneAccessToken: vi.fn(),
}));

vi.mock("@/lib/api/service", () => ({
  createServiceClient: () => ({ post: mocks.post }),
}));
vi.mock("@/lib/auth-token", () => ({
  peekDecaneAccessToken: mocks.peekDecaneAccessToken,
}));

import { getUpgradeStatus, linkAccounts, provisionAccount } from "./api";

const DECANE = "old-session-token";
const CLERK = "new-session-token";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.peekDecaneAccessToken.mockReturnValue(DECANE);
  mocks.post.mockResolvedValue({ linked: true, uid: "uid-1" });
  vi.stubGlobal("fetch", mocks.fetch);
});

describe("wallet-upgrade session proofs", () => {
  it("link sends both fresh session tokens in their dedicated headers", async () => {
    const getToken = vi.fn().mockResolvedValue(CLERK);
    await linkAccounts(getToken);
    expect(getToken).toHaveBeenCalledOnce();
    expect(mocks.post).toHaveBeenCalledWith("/link", undefined, {
      headers: {
        "x-legacy-decane-authorization": `Bearer ${DECANE}`,
        "x-clerk-authorization": `Bearer ${CLERK}`,
      },
    });
  });

  it("status sends the fresh session token and same-origin cookies", async () => {
    mocks.fetch.mockResolvedValue(
      Response.json({ success: true, data: { linked: false, uid: null, method: null } })
    );
    await getUpgradeStatus(async () => CLERK);
    expect(mocks.fetch).toHaveBeenCalledWith("/api/wallet-upgrade/status", {
      cache: "no-store",
      credentials: "same-origin",
      headers: { "x-clerk-authorization": `Bearer ${CLERK}` },
    });
  });

  it("provision sends the fresh session token", async () => {
    mocks.fetch.mockResolvedValue(
      Response.json({ success: true, data: { uid: "uid-1", created: true } })
    );
    await provisionAccount(async () => CLERK);
    expect(mocks.fetch).toHaveBeenCalledWith("/api/wallet-upgrade/provision", {
      method: "POST",
      credentials: "same-origin",
      headers: { "x-clerk-authorization": `Bearer ${CLERK}` },
    });
  });
});
