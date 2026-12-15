import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { isReferralCode } from "@/lib/referral-code";

// The route guard behind the launch gate (see lib/launch-gate.ts). While the
// site is closed, by the clock or by ALLOW_ACCESS=false, every request except
// the pages the closed site serves is turned away, so typing /dashboard (or
// any other path) by hand goes nowhere. The clock is read on every request, so
// the site opens itself at NEXT_PUBLIC_LAUNCH_AT without a redeploy. The
// client-side gate swaps the film for the countdown and gates the landing
// CTAs; this one backstops direct navigation, which no client check can.
//
// The two closed states are turned away differently, because they mean
// different things to a crawler:
//
//   Pre-launch redirects to the landing page. There is nothing at those URLs
//   yet, and 302-to-marketing is the honest answer.
//
//   Maintenance rewrites in place and answers 503. The URLs are real and will
//   work again within the hour, so the address stays in the bar (a bookmarked
//   /portfolio comes back on refresh rather than dumping the user home) and
//   crawlers are told to come back rather than that the page has moved.

// The closed site's own endpoints. The landing page is what it serves while
// shut, so the routes that page calls have to survive the guard.
const OPEN_PATHS = new Set(["/", "/api/waitlist", "/api/webhooks/dextopus"]);

// Under maintenance the legal documents are the pages that stay genuinely
// open: they do not depend on the app being up, and they should keep
// answering 200 so they stay reachable and indexed. Everything else, the
// landing page included, is closed.
const MAINTENANCE_OPEN_PATHS = new Set(["/privacy", "/terms", "/api/webhooks/dextopus"]);

// How long a crawler should wait before trying again, in seconds. Deliberately
// short: it is a hint, and an hour is long enough to be polite without telling
// Google to stay away for the rest of the day.
const RETRY_AFTER_SECONDS = "3600";

function underMaintenance(): boolean {
  return process.env.ALLOW_ACCESS === "false";
}

function beforeLaunch(): boolean {
  const raw = process.env.NEXT_PUBLIC_LAUNCH_AT;
  if (!raw) return false;
  const launchAt = Date.parse(raw);
  return Number.isFinite(launchAt) && Date.now() < launchAt;
}

// A closed page still renders, so without this the maintenance page would be
// served with a 200 and indexed as the site's own content, the landing page
// included. The rewrite target is the landing route, which under maintenance
// renders the maintenance page; rewriting "/" to itself is a no-op that still
// carries the status.
function closedResponse(request: NextRequest): NextResponse {
  const response = NextResponse.rewrite(new URL("/", request.url), { status: 503 });
  response.headers.set("Retry-After", RETRY_AFTER_SECONDS);
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

// A shared link carries its sharer's referral code as ?ref=<code>, on whatever
// page it points at: a market, a Last Man round, a gist room. The /r/<code>
// landing route is only one way in, and it is the one nobody uses when they
// are sharing a game rather than an invite.
//
// The code lands in the same cookie the landing route writes, so the claim
// afterwards is the one flow. The query stays in the address (2026-10-01): a
// signed-in user's own code lives there on purpose so links copied from the
// bar credit them, and the client swaps a visitor's bar to their own code once
// they sign in (ADR-2026-10-01-referral-code-in-address-bar). Stripping it
// here would bounce every refresh through a redirect.
//
// First writer wins: a visitor who already has a code keeps it. The referral
// belongs to whoever brought them first, and a later link must not take it.
const REF_QUERY = "ref";
const REF_COOKIE = "ark_ref";
const REF_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

// The code to store for this request, or null. Pages only: the matcher also
// covers /api, and a referral arrives on a page somebody opened, never on a
// request the app made itself.
function referralToStore(request: NextRequest): string | null {
  if (request.nextUrl.pathname.startsWith("/api/")) return null;
  const code = request.nextUrl.searchParams.get(REF_QUERY);
  if (!code) return null;
  const normalized = code.trim().toLowerCase();
  if (!isReferralCode(normalized) || request.cookies.has(REF_COOKIE)) return null;
  return normalized;
}

function route(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (underMaintenance()) {
    if (MAINTENANCE_OPEN_PATHS.has(pathname)) return NextResponse.next();
    return closedResponse(request);
  }

  if (!beforeLaunch()) return NextResponse.next();
  if (OPEN_PATHS.has(pathname)) return NextResponse.next();
  // The query rides along, so a campaign link keeps its tags.
  const home = new URL("/", request.url);
  home.search = request.nextUrl.search;
  return NextResponse.redirect(home);
}

// The gates decide the response; the referral cookie rides on whichever one
// they chose, so a code on a closed site is still kept.
export function gate(request: NextRequest): NextResponse {
  const response = route(request);
  const code = referralToStore(request);
  if (code) {
    // Readable by client script on purpose: the claim hook needs the value.
    response.cookies.set(REF_COOKIE, code, {
      maxAge: REF_MAX_AGE_SECONDS,
      path: "/",
      sameSite: "lax",
    });
  }
  return response;
}

// Clerk runs only on deployments that have its keys, so a build without them
// behaves exactly as before. Clerk is additive during the Decane window: it
// reads the session and attaches its headers, but it protects nothing here
// (routes stay public by default), and the gates above still decide the
// response. See docs/CLERK_AND_WALLET_MIGRATION_PLAN.md.
const clerkEnabled = Boolean(
  process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
);
const withClerk = clerkEnabled ? clerkMiddleware((_auth, request) => gate(request)) : null;

// Clerk's `clerkMiddleware` turns our NextResponse.next() into a same-URL
// rewrite and encodes request headers through Next's `x-middleware-override-*`
// protocol. That protocol deletes every request header absent from the
// override list — and Next strips the RSC flight headers (`rsc`,
// `next-router-state-tree`, …) before middleware runs, so they vanish before
// the app renderer and RSC navigations fail with
// `Expected RSC response, got text/html`. Instead, pass Clerk's auth headers
// through as ordinary response headers (which Next copies onto the request)
// and let Next continue the request with its original headers intact.
export function preserveClerkAuthHeaders(response: Response, request: NextRequest): Response {
  const override = response.headers.get("x-middleware-override-headers");
  if (override === null) return response;
  if (response.status !== 200 || response.headers.has("location")) return response;

  // Only unwrap Clerk's same-URL next() rewrite. A real rewrite (for example
  // the maintenance gate's rewrite to "/") must keep its destination.
  const rewrite = response.headers.get("x-middleware-rewrite");
  if (rewrite) {
    try {
      const target = new URL(rewrite, request.url);
      if (
        target.pathname !== request.nextUrl.pathname ||
        target.search !== request.nextUrl.search
      ) {
        return response;
      }
    } catch {
      return response;
    }
  }

  const forwarded: Array<[string, string]> = [];
  const remove: string[] = [];
  for (const [name, value] of response.headers) {
    if (name === "x-middleware-override-headers" || name === "x-middleware-rewrite") {
      remove.push(name);
      continue;
    }
    if (name.startsWith("x-middleware-request-")) {
      const original = name.slice("x-middleware-request-".length);
      if (original.toLowerCase().startsWith("x-clerk-")) forwarded.push([original, value]);
      remove.push(name);
    }
  }
  for (const name of remove) response.headers.delete(name);
  for (const [name, value] of forwarded) response.headers.set(name, value);
  response.headers.set("x-middleware-next", "1");
  return response;
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!withClerk) return gate(request);
  const response = await withClerk(request, event);
  if (!response) return gate(request);
  return preserveClerkAuthHeaders(response, request);
}

export const config = {
  // Static assets and any dotted file (icons, images, fonts) stay reachable —
  // the landing page is built from them.
  matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"],
};
