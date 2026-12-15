import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { POST, verifyDextopusWebhookSignature } from "./route";

const SECRET = "whsec_test_secret";
const BODY = JSON.stringify({
  event: "deposit.completed",
  timestamp: Date.now(),
  data: {
    userId: "0xuser",
    depositId: "dep_1",
    requestId: "0xreq",
    status: "COMPLETED",
    settlementAmount: "990000",
  },
});

function sign(raw: string, timestamp: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
}

function postRequest(body = BODY, headers: Record<string, string> = {}): NextRequest {
  const timestamp = headers["x-signature-timestamp"] ?? String(Date.now());
  return new NextRequest("http://app.test/api/webhooks/dextopus", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "x-signature-timestamp": timestamp,
      "x-signature-sha256": headers["x-signature-sha256"] ?? sign(body, timestamp),
      ...headers,
    },
  });
}

beforeEach(() => {
  vi.stubEnv("DEXTOPUS_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("DEXTOPUS_WEBHOOK_TOLERANCE_SECONDS", "300");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/webhooks/dextopus", () => {
  it("accepts a valid signed deposit event", async () => {
    const res = await POST(postRequest());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
  });

  it("rejects a missing or invalid signature", async () => {
    expect((await POST(postRequest(BODY, { "x-signature-sha256": "0".repeat(64) }))).status).toBe(
      401
    );
    expect(
      (
        await POST(
          new NextRequest("http://app.test/api/webhooks/dextopus", {
            method: "POST",
            body: BODY,
            headers: { "content-type": "application/json" },
          })
        )
      ).status
    ).toBe(401);
  });

  it("rejects a stale timestamp", async () => {
    const old = String(Date.now() - 10 * 60_000);
    const res = await POST(
      postRequest(BODY, {
        "x-signature-timestamp": old,
        "x-signature-sha256": sign(BODY, old),
      })
    );
    expect(res.status).toBe(401);
  });

  it("answers 503 when the webhook secret is not configured", async () => {
    vi.stubEnv("DEXTOPUS_WEBHOOK_SECRET", "");
    expect((await POST(postRequest())).status).toBe(503);
  });

  it("rejects malformed JSON and acknowledges unknown events", async () => {
    const badJson = "{";
    expect((await POST(postRequest(badJson))).status).toBe(400);

    const unknown = JSON.stringify({ event: "something.else", data: {} });
    const res = await POST(postRequest(unknown));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, ignored: true });
  });

  it("verifies the raw signature directly", () => {
    const timestamp = String(Date.now());
    const signature = sign(BODY, timestamp);
    expect(verifyDextopusWebhookSignature(BODY, timestamp, signature, SECRET)).toBe(true);
    expect(verifyDextopusWebhookSignature(BODY, timestamp, signature, "wrong")).toBe(false);
  });
});
