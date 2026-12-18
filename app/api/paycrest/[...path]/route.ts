import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { extractAccessToken, getRequestIdentity, verifyRequest } from "@/lib/server/auth";
import {
  createPaycrestOfframpOrder,
  createPaycrestOnrampOrder,
  getPaycrestCurrencies,
  getPaycrestInstitutions,
  getPaycrestOrder,
  getPaycrestQuote,
  ONRAMP_CURRENCIES,
  PaycrestError,
  quotePaycrestOfframpFees,
  verifyPaycrestAccount,
} from "@/lib/server/paycrest";
import { parseUnits } from "@/lib/paycrest/amounts";
import { PAYCREST_TOKENS } from "@/lib/paycrest/types";
import { wsapiService } from "@/lib/wsapi-base";

// The browser's only door to Paycrest (docs/adr/ADR-2026-11-24-paycrest-ramping.md).
// Rates, currencies and bank lists are public. Account checks and orders need
// a session, and the wallet on every order is the session's own embedded EVM
// wallet, set here: the browser never names one, so no user can make another
// user's wallet the refund target or the recipient. Paycrest has no notion of
// our users, so an order is only read back to the wallet it belongs to.
// KYC fields pass straight through to Paycrest and are never logged. A
// returning user may ask the server to reuse their saved profile instead of
// sending the raw fields from the browser; this route reads the full profile
// straight from user-management and saves it only after Paycrest accepts the
// onramp order.

const TOKEN_DECIMALS = 6; // USDC and USDT on Base
const FIAT_DECIMALS = 2;
const PROFILE_TIMEOUT_MS = 8_000;

const currencyCode = z.string().regex(/^[A-Z]{3}$/);
const decimalText = z.string().regex(/^\d+(\.\d+)?$/);
const institution = z.string().regex(/^[A-Z0-9]{4,16}$/);
const accountIdentifier = z.string().regex(/^[0-9A-Za-z+-]{4,32}$/);
const accountName = z.string().trim().min(2).max(120);
const reference = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

// A positive amount no finer than its unit allows, checked in bigint.
const amountIn = (decimals: number) =>
  decimalText.refine((text) => {
    const units = parseUnits(text, decimals);
    return units !== null && units > 0n;
  }, "Invalid amount");

const refundAccountSchema = z
  .object({
    institution,
    accountIdentifier,
    accountName,
  })
  .strict();

const kycSchema = z
  .object({
    fullName: accountName,
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idType: z.enum(["BVN", "nationalID"]),
    // NGN's BVN and NIN are both 11 digits, the only corridor taken today.
    idNumber: z.string().regex(/^\d{11}$/),
  })
  .strict();

const offrampBody = z
  .object({
    amount: amountIn(TOKEN_DECIMALS),
    token: z.enum(PAYCREST_TOKENS),
    currency: currencyCode,
    rate: decimalText.optional(),
    providerIds: z
      .array(z.string().regex(/^[A-Za-z]{8}$/))
      .max(3)
      .optional(),
    recipient: z
      .object({
        institution,
        accountIdentifier,
        accountName,
        memo: z.string().trim().min(1).max(140),
      })
      .strict(),
    reference,
  })
  .strict();

const onrampBaseShape = {
  amount: amountIn(FIAT_DECIMALS),
  token: z.enum(PAYCREST_TOKENS),
  currency: currencyCode.refine((c) => ONRAMP_CURRENCIES.includes(c), "Unsupported currency"),
  reference,
};

const manualOnrampBody = z
  .object({
    ...onrampBaseShape,
    refundAccount: refundAccountSchema,
    kyc: kycSchema,
  })
  .strict();

const savedOnrampBody = z
  .object({
    ...onrampBaseShape,
    useSavedProfile: z.literal(true),
  })
  .strict();

const onrampBody = z.union([savedOnrampBody, manualOnrampBody]);

// The full profile user-management returns only to this server-side proxy.
const savedProfileFullSchema = z
  .object({
    currency: currencyCode,
    refundAccount: refundAccountSchema,
    kyc: kycSchema,
    updatedAt: z.string(),
  })
  .strict();

interface SavedProfilePayload {
  currency: string;
  refundAccount: z.infer<typeof refundAccountSchema>;
  kyc: z.infer<typeof kycSchema>;
}

const verifyBody = z.object({ institution, accountIdentifier }).strict();

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function ok(data: unknown, cacheSeconds?: number) {
  return NextResponse.json(
    { success: true, data },
    cacheSeconds
      ? {
          headers: {
            "cache-control": `public, s-maxage=${cacheSeconds}, stale-while-revalidate=60`,
          },
        }
      : { headers: { "cache-control": "no-store" } }
  );
}

function fromError(error: unknown) {
  if (error instanceof PaycrestError) return fail(error.status, error.code, error.message);
  // Network or timeout: logged (without any request body) and reported.
  console.error("Paycrest proxy failed:", error instanceof Error ? error.message : error);
  return fail(502, "SERVICE_UNAVAILABLE", "Paycrest unreachable");
}

interface CallerSession {
  wallet: string;
  userId: string;
  token: string;
}

async function sessionOf(req: NextRequest): Promise<CallerSession | NextResponse> {
  const claims = await verifyRequest(req);
  if (!claims) return fail(401, "UNAUTHORIZED", "Sign in first.");
  const token = extractAccessToken(req);
  if (!token) return fail(401, "UNAUTHORIZED", "Sign in first.");
  const identity = await getRequestIdentity(req, claims);
  if (!identity?.userId) return fail(401, "UNAUTHORIZED", "Sign in first.");
  if (!identity.evmAddress) return fail(409, "NO_WALLET", "No wallet on this account yet.");
  return { wallet: identity.evmAddress, userId: identity.userId, token };
}

function userManagementBase(): string {
  return process.env.USER_MANAGEMENT_API_URL ?? wsapiService("user-management");
}

function parseJson(text: string): unknown | null {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Fetch the caller's full saved profile directly from user-management. Only
 * this route (never the browser-facing proxy) sends the reveal header. The
 * profile is validated strictly before any field reaches Paycrest.
 */
async function loadSavedProfile(
  session: CallerSession,
  expectedCurrency: string
): Promise<SavedProfilePayload | NextResponse> {
  const base = userManagementBase();
  if (!base) return fail(503, "NOT_CONFIGURED", "Saved deposit details are not configured.");

  let res: Response;
  try {
    res = await fetch(`${base}/users/${encodeURIComponent(session.userId)}/paycrest/profile`, {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${session.token}`,
        "x-paycrest-profile-reveal": "full",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
    });
  } catch {
    return fail(502, "SERVICE_UNAVAILABLE", "Saved deposit details are unavailable.");
  }

  const text = await res.text().catch(() => "");
  const json = parseJson(text);
  if (!res.ok) {
    if (res.status === 503) {
      return fail(503, "NOT_CONFIGURED", "Saved deposit details are not configured.");
    }
    if (res.status === 401) return fail(401, "UNAUTHORIZED", "Sign in first.");
    if (res.status === 403) return fail(403, "FORBIDDEN", "That isn't your account.");
    return fail(502, "SERVICE_UNAVAILABLE", "Saved deposit details are unavailable.");
  }

  const envelope = z.object({ success: z.literal(true), data: z.unknown() }).safeParse(json);
  if (!envelope.success) {
    return fail(502, "BAD_RESPONSE", "Saved deposit details are unavailable.");
  }
  if (envelope.data.data === null) {
    return fail(409, "SAVED_PROFILE_REQUIRED", "Enter your deposit details to continue.");
  }
  const parsed = savedProfileFullSchema.safeParse(envelope.data.data);
  if (!parsed.success || parsed.data.currency !== expectedCurrency) {
    return fail(409, "SAVED_PROFILE_REQUIRED", "Enter your deposit details to continue.");
  }
  const { currency, refundAccount, kyc } = parsed.data;
  return { currency, refundAccount, kyc };
}

/**
 * Save or refresh the verified profile after Paycrest accepts an onramp
 * order. Best-effort: the accepted order must still reach the user even if
 * this write fails, and no response body, token, user id or KYC value is ever
 * logged here.
 */
async function persistSavedProfile(
  session: CallerSession,
  profile: SavedProfilePayload
): Promise<void> {
  const base = userManagementBase();
  if (!base) return;
  try {
    const res = await fetch(
      `${base}/users/${encodeURIComponent(session.userId)}/paycrest/profile`,
      {
        method: "PUT",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(profile),
        cache: "no-store",
        signal: AbortSignal.timeout(PROFILE_TIMEOUT_MS),
      }
    );
    if (!res.ok) console.error("Saved Paycrest profile update failed:", res.status);
    await res.text().catch(() => "");
  } catch {
    console.error("Saved Paycrest profile update failed");
  }
}

async function readBody<T>(req: NextRequest, schema: z.ZodType<T>): Promise<T | NextResponse> {
  const json: unknown = await req.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // Paths only: the values may be KYC data and are not echoed.
    const fields = parsed.error.issues.map((i) => i.path.join(".") || "body").join(", ");
    return fail(400, "INVALID_REQUEST", `Invalid request: ${fields}`);
  }
  return parsed.data;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  try {
    if (path.length === 1 && path[0] === "currencies") {
      return ok(await getPaycrestCurrencies(), 600);
    }
    if (path.length === 2 && path[0] === "institutions") {
      if (!currencyCode.safeParse(path[1]).success)
        return fail(400, "INVALID_REQUEST", "Bad currency");
      return ok(await getPaycrestInstitutions(path[1]), 600);
    }
    if (path.length === 4 && path[0] === "rates") {
      const [, token, amount, fiat] = path;
      const valid =
        z.enum(PAYCREST_TOKENS).safeParse(token).success &&
        amountIn(TOKEN_DECIMALS).safeParse(amount).success &&
        currencyCode.safeParse(fiat).success;
      if (!valid) return fail(400, "INVALID_REQUEST", "Bad rate request");
      return ok(await getPaycrestQuote(token, amount, fiat));
    }
    if (path.length === 3 && path[0] === "fees") {
      const [, token, amount] = path;
      const valid =
        z.enum(PAYCREST_TOKENS).safeParse(token).success &&
        amountIn(TOKEN_DECIMALS).safeParse(amount).success;
      if (!valid) return fail(400, "INVALID_REQUEST", "Bad fee request");
      return ok(await quotePaycrestOfframpFees(token, amount));
    }
    if (path.length === 2 && path[0] === "orders") {
      if (!/^[A-Za-z0-9-]{1,64}$/.test(path[1])) return fail(404, "NOT_FOUND", "Not found");
      const session = await sessionOf(req);
      if (session instanceof NextResponse) return session;
      const { order, owner } = await getPaycrestOrder(path[1]);
      // Someone else's order reads exactly like a missing one.
      if (!owner || owner.toLowerCase() !== session.wallet.toLowerCase()) {
        return fail(404, "NOT_FOUND", "Not found");
      }
      return ok(order);
    }
  } catch (error) {
    return fromError(error);
  }
  return fail(404, "NOT_FOUND", "Not found");
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const joined = (await ctx.params).path.join("/");
  if (joined !== "verify-account" && joined !== "orders/offramp" && joined !== "orders/onramp") {
    return fail(404, "NOT_FOUND", "Not found");
  }
  const session = await sessionOf(req);
  if (session instanceof NextResponse) return session;
  try {
    if (joined === "verify-account") {
      const body = await readBody(req, verifyBody);
      if (body instanceof NextResponse) return body;
      return ok(await verifyPaycrestAccount(body.institution, body.accountIdentifier));
    }
    if (joined === "orders/offramp") {
      const body = await readBody(req, offrampBody);
      if (body instanceof NextResponse) return body;
      return ok(await createPaycrestOfframpOrder(body, session.wallet));
    }
    const body = await readBody(req, onrampBody);
    if (body instanceof NextResponse) return body;
    if ("useSavedProfile" in body) {
      const profile = await loadSavedProfile(session, body.currency);
      if (profile instanceof NextResponse) return profile;
      const created = await createPaycrestOnrampOrder(
        {
          amount: body.amount,
          token: body.token,
          currency: body.currency,
          reference: body.reference,
          refundAccount: profile.refundAccount,
          kyc: profile.kyc,
        },
        session.wallet
      );
      await persistSavedProfile(session, profile);
      return ok(created);
    }
    const created = await createPaycrestOnrampOrder(body, session.wallet);
    await persistSavedProfile(session, {
      currency: body.currency,
      refundAccount: body.refundAccount,
      kyc: body.kyc,
    });
    return ok(created);
  } catch (error) {
    return fromError(error);
  }
}
