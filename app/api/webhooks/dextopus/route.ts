import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";

const SUPPORTED_EVENTS = new Set([
  "deposit.created",
  "deposit.completed",
  "deposit.failed",
  "deposit.refunded",
]);

function toleranceSeconds(): number {
  const parsed = Number(process.env.DEXTOPUS_WEBHOOK_TOLERANCE_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 300;
}

/** Verify Dextopus's HMAC-SHA256 timestamped signature over `${timestamp}.${rawBody}`. */
export function verifyDextopusWebhookSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
  secret: string,
  nowMs = Date.now()
): boolean {
  if (!secret || !timestamp || !signature) return false;
  if (!/^[a-fA-F0-9]{64}$/.test(signature)) return false;

  const numeric = Number(timestamp);
  if (!Number.isFinite(numeric)) return false;
  // Dextopus signs the timestamp in milliseconds; accept seconds too.
  const timestampMs = numeric < 1e12 ? numeric * 1000 : numeric;
  if (Math.abs(nowMs - timestampMs) > toleranceSeconds() * 1000) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  const supplied = Buffer.from(signature, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function stringField(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" ? value : null;
}

export async function POST(req: NextRequest) {
  const secret = process.env.DEXTOPUS_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { success: false, error: "Webhook is not configured" },
      { status: 503 }
    );
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json({ success: false, error: "Unreadable body" }, { status: 400 });
  }

  const timestamp = req.headers.get("x-signature-timestamp");
  const signature = req.headers.get("x-signature-sha256");
  if (!verifyDextopusWebhookSignature(rawBody, timestamp, signature, secret)) {
    return NextResponse.json({ success: false, error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const body = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const event = typeof body.event === "string" ? body.event : "";
  if (!SUPPORTED_EVENTS.has(event)) {
    console.warn("[dextopus-webhook] ignored unsupported event", event || "(missing)");
    return NextResponse.json({ received: true, ignored: true });
  }

  const data =
    body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : {};
  // Structured, non-secret summary for delivery diagnostics / future notifications.
  console.info(
    "[dextopus-webhook]",
    JSON.stringify({
      event,
      userId: stringField(data, "userId"),
      depositId: stringField(data, "depositId"),
      requestId: stringField(data, "requestId"),
      depositAddress: stringField(data, "depositAddress"),
      status: stringField(data, "status"),
      originChainId: typeof data.originChainId === "number" ? data.originChainId : null,
      settlementChainId: typeof data.settlementChainId === "number" ? data.settlementChainId : null,
      settlementAmount: stringField(data, "settlementAmount"),
      originTxHash: stringField(data, "originTxHash"),
      settlementTxHash: stringField(data, "settlementTxHash"),
    })
  );

  return NextResponse.json({ received: true });
}
