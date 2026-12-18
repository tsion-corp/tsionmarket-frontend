import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Wiring tests against the handler: it holds the allow-list, decides what
// needs a session, stamps the session wallet onto orders and hides other
// users' orders. Only Paycrest's HTTP API (fetch) and the session are faked.

vi.mock("server-only", () => ({}));

const { verifyRequest, getRequestIdentity, extractAccessToken } = vi.hoisted(() => ({
  verifyRequest: vi.fn(),
  getRequestIdentity: vi.fn(),
  extractAccessToken: vi.fn(),
}));
vi.mock("@/lib/server/auth", () => ({ verifyRequest, getRequestIdentity, extractAccessToken }));

import { GET, POST } from "./route";

const WALLET = "0xAbC0000000000000000000000000000000000001";
const OTHER = "0xdef0000000000000000000000000000000000002";

const ctx = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const get = (path: string) => new NextRequest(`http://app.test/api/paycrest/${path}`);
const post = (path: string, body: unknown) =>
  new NextRequest(`http://app.test/api/paycrest/${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });

function upstream(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  );
}

function signedIn(address: string | null = WALLET) {
  verifyRequest.mockResolvedValue({ provider: "decane", userId: "user", sessionId: "s-1" });
  extractAccessToken.mockReturnValue("caller-token");
  getRequestIdentity.mockResolvedValue({
    userId: "user",
    evmAddress: address,
    solanaAddress: null,
  });
}

function sentBody() {
  const call = [...vi.mocked(fetch).mock.calls]
    .reverse()
    .find(([input]) => String(input).startsWith("https://api.paycrest.io/"));
  const init = call![1] as RequestInit;
  return JSON.parse(String(init.body));
}

const offramp = {
  amount: "25.5",
  token: "USDC",
  currency: "NGN",
  rate: "1441.2",
  providerIds: ["YyPrHKaI"],
  recipient: {
    institution: "GTBINGLA",
    accountIdentifier: "0123456789",
    accountName: "Ada Obi",
    memo: "Ark withdrawal",
  },
  reference: "offramp-0f1e2d3c",
};

const onramp = {
  amount: "50000",
  token: "USDC",
  currency: "NGN",
  refundAccount: {
    institution: "GTBINGLA",
    accountIdentifier: "0123456789",
    accountName: "Ada Obi",
  },
  kyc: { fullName: "Ada Obi", birthDate: "1990-04-12", idType: "BVN", idNumber: "22212345678" },
  reference: "onramp-0f1e2d3c",
};

const USER_MANAGEMENT = "http://users.test";
const fullSavedProfile = {
  currency: "NGN",
  refundAccount: {
    institution: "GTBINGLA",
    accountIdentifier: "0123456789",
    accountName: "Ada Obi",
  },
  kyc: { fullName: "Ada Obi", birthDate: "1990-04-12", idType: "BVN", idNumber: "22212345678" },
  updatedAt: "2026-12-18T12:00:00.000Z",
};

const savedOnramp = {
  amount: "50000",
  token: "USDC",
  currency: "NGN",
  reference: "onramp-saved-0f1e2d",
  useSavedProfile: true,
};

const createdOnrampEnvelope = {
  status: "success",
  data: {
    id: "660e8400-e29b-41d4-a716-446655440000",
    status: "initiated",
    amount: "34.2",
    providerAccount: {
      institution: "Guaranty Trust Bank",
      accountIdentifier: "9988776655",
      accountName: "Provider / Ada Obi",
      amountToTransfer: "50000",
      currency: "NGN",
      validUntil: "2026-11-24T10:05:00Z",
    },
  },
};

function paycrestOnrampTransport(
  overrides: {
    order?: () => Promise<Response> | Response;
    profileGet?: () => Promise<Response> | Response;
    profilePut?: () => Promise<Response> | Response;
  } = {}
) {
  vi.mocked(fetch).mockImplementation((input, init) => {
    const url = String(input);
    const method = (init as RequestInit | undefined)?.method ?? "GET";
    if (url.startsWith(USER_MANAGEMENT)) {
      if (method === "PUT") {
        return Promise.resolve(overrides.profilePut?.() ?? upstream({ success: true, data: {} }));
      }
      return Promise.resolve(
        overrides.profileGet?.() ?? upstream({ success: true, data: fullSavedProfile })
      );
    }
    if (url.includes("/settings/ramp-fees")) {
      return upstream({ success: true, data: { paycrestSenderFeePercent: "2" } });
    }
    if (url.endsWith("/v2/tokens")) {
      return upstream({
        status: "success",
        data: [{ symbol: "USDC", network: "base", decimals: 6, networkFee: "0.02" }],
      });
    }
    if (url.includes("/v2/rates/")) {
      return upstream({
        status: "success",
        data: { buy: { rate: "1517.59", providerIds: ["etoMCRIY"] }, sell: null },
      });
    }
    return Promise.resolve(overrides.order?.() ?? upstream(createdOnrampEnvelope, 201));
  });
}

function callsTo(url: string, method?: string) {
  return vi.mocked(fetch).mock.calls.filter(([input, init]) => {
    if (String(input) !== url) return false;
    return method ? ((init as RequestInit | undefined)?.method ?? "GET") === method : true;
  });
}

const createdOfframp = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  status: "initiated",
  amount: "25.5",
  providerAccount: {
    network: "base",
    receiveAddress: "0x2222222222222222222222222222222222222222",
    validUntil: "2026-11-24T10:05:00Z",
    amountToTransfer: "25.62",
    currency: "USDC",
  },
};

beforeEach(() => {
  verifyRequest.mockReset();
  getRequestIdentity.mockReset();
  extractAccessToken.mockReset();
  vi.stubGlobal("fetch", vi.fn());
  vi.stubEnv("PAYCREST_API_KEY", "test-key");
  vi.stubEnv("USER_MANAGEMENT_API_URL", "http://users.test");
});

describe("public reads", () => {
  it("serves a quote without a session", async () => {
    verifyRequest.mockResolvedValue(null);
    vi.mocked(fetch).mockReturnValue(
      upstream({ status: "success", data: { sell: { rate: "1441.2", providerIds: [] } } })
    );
    const res = await GET(get("rates/USDC/10/NGN"), ctx("rates/USDC/10/NGN"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { buy: null, sell: { rate: "1441.2", providerIds: [] } },
    });
  });

  it("serves an offramp fee quote without a session", async () => {
    vi.mocked(fetch).mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/settings/ramp-fees")) {
        return upstream({ success: true, data: { paycrestSenderFeePercent: "2" } });
      }
      return upstream({
        status: "success",
        data: [{ symbol: "USDC", network: "base", decimals: 6, networkFee: "0.02" }],
      });
    });
    const res = await GET(get("fees/USDC/25"), ctx("fees/USDC/25"));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({
      senderFeePercent: "2",
      senderFee: "0.5",
      transactionFee: "0.02",
      amountToTransfer: "25.52",
    });
  });

  it("serves the bank list for a currency without a session, cached", async () => {
    vi.mocked(fetch).mockReturnValue(
      upstream({ status: "success", data: [{ name: "GTBank", code: "GTBINGLA", type: "bank" }] })
    );
    const res = await GET(get("institutions/NGN"), ctx("institutions/NGN"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=600");
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("https://api.paycrest.io/v2/institutions/NGN");
  });

  it("refuses tokens outside the allow-list and malformed amounts before calling out", async () => {
    for (const path of [
      "rates/CNGN/10/NGN",
      "rates/USDC/1e3/NGN",
      "rates/USDC/0/NGN",
      "institutions/ngn",
    ]) {
      const res = await GET(get(path), ctx(path));
      expect(res.status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not proxy anything off the allow-list", async () => {
    signedIn();
    for (const path of ["sender/orders", "orders", "webhooks", "tokens/extra"]) {
      expect((await GET(get(path), ctx(path))).status).toBe(404);
    }
    expect((await POST(post("sender/orders", {}), ctx("sender/orders"))).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("orders and account checks", () => {
  it("need a session", async () => {
    verifyRequest.mockResolvedValue(null);
    for (const path of ["verify-account", "orders/offramp", "orders/onramp"]) {
      expect((await POST(post(path, {}), ctx(path))).status).toBe(401);
    }
    expect((await GET(get("orders/abc"), ctx("orders/abc"))).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stamps the session wallet as the offramp's refund address", async () => {
    signedIn();
    vi.mocked(fetch).mockImplementation(() =>
      upstream({ status: "success", data: createdOfframp }, 201)
    );
    const res = await POST(post("orders/offramp", offramp), ctx("orders/offramp"));
    expect(res.status).toBe(200);
    expect(sentBody().source.refundAddress).toBe(WALLET);
    const body = await res.json();
    expect(body.data.deposit.amountToTransfer).toBe("25.62");
  });

  it("refuses a browser-supplied wallet instead of quietly overriding it", async () => {
    signedIn();
    const res = await POST(
      post("orders/offramp", { ...offramp, refundAddress: OTHER }),
      ctx("orders/offramp")
    );
    expect(res.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses amounts finer than the token's six decimals", async () => {
    signedIn();
    const res = await POST(
      post("orders/offramp", { ...offramp, amount: "1.0000001" }),
      ctx("orders/offramp")
    );
    expect(res.status).toBe(400);
  });

  it("sends the onramp's tokens to the session wallet only", async () => {
    signedIn();
    vi.mocked(fetch).mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/settings/ramp-fees")) {
        return upstream({ success: true, data: { paycrestSenderFeePercent: "2" } });
      }
      if (url.endsWith("/v2/tokens")) {
        return upstream({
          status: "success",
          data: [{ symbol: "USDC", network: "base", decimals: 6, networkFee: "0.02" }],
        });
      }
      if (url.includes("/v2/rates/")) {
        return upstream({
          status: "success",
          data: { buy: { rate: "1517.59", providerIds: ["etoMCRIY"] }, sell: null },
        });
      }
      return upstream(
        {
          status: "success",
          data: {
            id: "660e8400-e29b-41d4-a716-446655440000",
            status: "initiated",
            amount: "34.2",
            providerAccount: {
              institution: "Guaranty Trust Bank",
              accountIdentifier: "0123456789",
              accountName: "Provider / Ada Obi",
              amountToTransfer: "50000",
              currency: "NGN",
              validUntil: "2026-11-24T10:05:00Z",
            },
          },
        },
        201
      );
    });
    const res = await POST(post("orders/onramp", onramp), ctx("orders/onramp"));
    expect(res.status).toBe(200);
    expect(sentBody().destination.recipient).toEqual({ address: WALLET, network: "base" });
    expect(sentBody().amount).toBe("48989.89");
  });

  it("rejects bad KYC without echoing the values back", async () => {
    signedIn();
    const res = await POST(
      post("orders/onramp", { ...onramp, kyc: { ...onramp.kyc, idNumber: "123" } }),
      ctx("orders/onramp")
    );
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).toContain("kyc.idNumber");
    expect(text).not.toContain('123"');
  });

  it("reuses the saved profile server-side and saves it again only after acceptance", async () => {
    signedIn();
    paycrestOnrampTransport();

    const res = await POST(post("orders/onramp", savedOnramp), ctx("orders/onramp"));
    expect(res.status).toBe(200);

    const profileUrl = `${USER_MANAGEMENT}/users/user/paycrest/profile`;
    const calls = vi.mocked(fetch).mock.calls;
    const profileGetIndex = calls.findIndex(
      ([input, init]) => String(input) === profileUrl && (init as RequestInit).method === "GET"
    );
    const orderIndex = calls.findIndex(([input, init]) => {
      const body = (init as RequestInit | undefined)?.body;
      return (
        String(input).endsWith("/sender/orders") &&
        (init as RequestInit).method === "POST" &&
        String(body).includes('"buy"') === false &&
        String(body).includes('"amountIn":"fiat"')
      );
    });
    const profilePutIndex = calls.findIndex(
      ([input, init]) => String(input) === profileUrl && (init as RequestInit).method === "PUT"
    );
    expect(profileGetIndex).toBeGreaterThanOrEqual(0);
    expect(orderIndex).toBeGreaterThan(profileGetIndex);
    expect(profilePutIndex).toBeGreaterThan(orderIndex);

    const getInit = calls[profileGetIndex][1] as RequestInit;
    expect(getInit.headers).toMatchObject({
      accept: "application/json",
      authorization: "Bearer caller-token",
      "x-paycrest-profile-reveal": "full",
    });
    expect(getInit.cache).toBe("no-store");

    const sent = JSON.parse(String((calls[orderIndex][1] as RequestInit).body));
    expect(sent.amount).toBe("48989.89");
    expect(sent.source.refundAccount).toEqual(fullSavedProfile.refundAccount);
    expect(sent.source.kyc.personDetails).toMatchObject({
      fullName: "Ada Obi",
      birthDate: "1990-04-12",
      idDocument: { type: "BVN", number: "22212345678" },
    });
    expect(sent.destination.recipient).toEqual({ address: WALLET, network: "base" });

    const putInit = calls[profilePutIndex][1] as RequestInit;
    expect(JSON.parse(String(putInit.body))).toEqual({
      currency: "NGN",
      refundAccount: fullSavedProfile.refundAccount,
      kyc: fullSavedProfile.kyc,
    });
    expect((putInit.headers as Record<string, string>).authorization).toBe("Bearer caller-token");
    expect(
      (putInit.headers as Record<string, string>)["x-paycrest-profile-reveal"]
    ).toBeUndefined();
  });

  it("refuses saved-profile mode with no saved profile before calling Paycrest", async () => {
    signedIn();
    paycrestOnrampTransport({ profileGet: () => upstream({ success: true, data: null }) });

    const res = await POST(post("orders/onramp", savedOnramp), ctx("orders/onramp"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("SAVED_PROFILE_REQUIRED");
    expect(callsTo(`${USER_MANAGEMENT}/users/user/paycrest/profile`)).toHaveLength(1);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(1);
  });

  it("refuses a saved profile for another currency", async () => {
    signedIn();
    paycrestOnrampTransport({
      profileGet: () => upstream({ success: true, data: { ...fullSavedProfile, currency: "KES" } }),
    });

    const res = await POST(post("orders/onramp", savedOnramp), ctx("orders/onramp"));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe("SAVED_PROFILE_REQUIRED");
    expect(vi.mocked(fetch).mock.calls).toHaveLength(1);
  });

  it("answers unconfigured saved profiles with 503 rather than a fake order", async () => {
    signedIn();
    paycrestOnrampTransport({
      profileGet: () =>
        upstream(
          { success: false, error: { code: "NOT_CONFIGURED", message: "not configured" } },
          503
        ),
    });

    const res = await POST(post("orders/onramp", savedOnramp), ctx("orders/onramp"));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("NOT_CONFIGURED");
  });

  it("rejects saved-profile mode carrying any raw KYC body field", async () => {
    signedIn();
    const res = await POST(
      post("orders/onramp", { ...savedOnramp, refundAccount: onramp.refundAccount }),
      ctx("orders/onramp")
    );
    expect(res.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("saves a manual onramp profile after Paycrest accepts the order", async () => {
    signedIn();
    paycrestOnrampTransport();

    const res = await POST(post("orders/onramp", onramp), ctx("orders/onramp"));
    expect(res.status).toBe(200);
    const profileUrl = `${USER_MANAGEMENT}/users/user/paycrest/profile`;
    const calls = vi.mocked(fetch).mock.calls;
    const orderIndex = calls.findIndex(
      ([input, init]) =>
        String(input).endsWith("/sender/orders") && (init as RequestInit).method === "POST"
    );
    const putIndex = calls.findIndex(
      ([input, init]) => String(input) === profileUrl && (init as RequestInit).method === "PUT"
    );
    expect(putIndex).toBeGreaterThan(orderIndex);
    expect(JSON.parse(String((calls[putIndex][1] as RequestInit).body))).toEqual({
      currency: "NGN",
      refundAccount: onramp.refundAccount,
      kyc: onramp.kyc,
    });
  });

  it("does not save a manual profile Paycrest refused", async () => {
    signedIn();
    paycrestOnrampTransport({
      order: () => upstream({ status: "error", message: "Invalid account", data: null }, 400),
    });

    const res = await POST(post("orders/onramp", onramp), ctx("orders/onramp"));
    expect(res.status).toBe(400);
    expect(callsTo(`${USER_MANAGEMENT}/users/user/paycrest/profile`, "PUT")).toHaveLength(0);
  });

  it("still returns the accepted order when saving the profile fails", async () => {
    signedIn();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    paycrestOnrampTransport({
      profilePut: () =>
        upstream({ success: false, error: { code: "PROFILE_UNREADABLE", message: "x" } }, 500),
    });

    const res = await POST(post("orders/onramp", onramp), ctx("orders/onramp"));
    expect(res.status).toBe(200);
    expect((await res.json()).data.id).toBe("660e8400-e29b-41d4-a716-446655440000");
    expect(errorSpy).toHaveBeenCalledWith("Saved Paycrest profile update failed:", 500);
    const logged = errorSpy.mock.calls.flat().join(" ");
    expect(logged).not.toContain("22212345678");
    expect(logged).not.toContain("Ada Obi");
    errorSpy.mockRestore();
  });

  it("refuses when the account has no wallet yet", async () => {
    signedIn(null);
    const res = await POST(post("orders/offramp", offramp), ctx("orders/offramp"));
    expect(res.status).toBe(409);
  });

  it("answers Paycrest's not-configured state as 503, not a fake order", async () => {
    signedIn();
    vi.stubEnv("PAYCREST_API_KEY", "");
    const res = await POST(post("orders/offramp", offramp), ctx("orders/offramp"));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("NOT_CONFIGURED");
  });
});

describe("order reads", () => {
  function orderOwnedBy(address: string) {
    return upstream({
      status: "success",
      data: {
        ...createdOfframp,
        direction: "offramp",
        source: { type: "crypto", currency: "USDC", network: "base", refundAddress: address },
        destination: { type: "fiat", currency: "NGN", recipient: {} },
      },
    });
  }

  it("returns the caller's own order, whatever the address case", async () => {
    signedIn();
    vi.mocked(fetch).mockReturnValue(orderOwnedBy(WALLET.toLowerCase()));
    const res = await GET(get(`orders/${createdOfframp.id}`), ctx(`orders/${createdOfframp.id}`));
    expect(res.status).toBe(200);
    expect((await res.json()).data.id).toBe(createdOfframp.id);
  });

  it("hides another user's order as not found", async () => {
    signedIn();
    vi.mocked(fetch).mockReturnValue(orderOwnedBy(OTHER));
    const res = await GET(get(`orders/${createdOfframp.id}`), ctx(`orders/${createdOfframp.id}`));
    expect(res.status).toBe(404);
  });
});
