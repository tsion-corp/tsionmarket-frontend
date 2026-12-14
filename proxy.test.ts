import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { gate, restoreDroppedRequestHeaders } from "./proxy";

// A shared link carries ?ref=<code> on whatever page it points at. Nothing read
// it before: only /r/<code> set the cookie, so attaching a code to a market or
// a game link attributed nobody (kash ADR-0015).

function visit(url: string, cookie?: string) {
  const request = new NextRequest(new URL(url));
  if (cookie) request.cookies.set("ark_ref", cookie);
  return gate(request);
}

// Stubbed here and cleared after, never cleared first: unstubbing at the START
// of a test wipes whatever another file had set, so a file that relies on it
// fails in a batch run and passes on its own.
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_LAUNCH_AT", "");
  vi.stubEnv("MAINTENANCE", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a referral code on a shared link", () => {
  it("is stored from any page, not just the invite route", () => {
    const res = visit("https://tsionark.com/casino/last-standing/274?ref=7k4m9x2p");
    expect(res.cookies.get("ark_ref")?.value).toBe("7k4m9x2p");
  });

  // The code now lives in the address bar on purpose (ADR-2026-10-01): a
  // signed-in user's bar carries their own code, so a refresh must not bounce
  // through a redirect. The visitor's own sign-in swaps the code client-side.
  it("stays in the address: no redirect", () => {
    const res = visit("https://tsionark.com/prediction?ref=7k4m9x2p&utm_source=x");
    expect(res.headers.get("Location")).toBeNull();
    expect(res.status).toBe(200);
    expect(res.cookies.get("ark_ref")?.value).toBe("7k4m9x2p");
  });

  it("still lets the launch gate send a closed site home, keeping the query", () => {
    vi.stubEnv("NEXT_PUBLIC_LAUNCH_AT", "2999-01-01T00:00:00Z");
    const res = visit("https://tsionark.com/prediction?ref=7k4m9x2p");
    expect(res.headers.get("Location")).toContain("ref=7k4m9x2p");
    expect(res.cookies.get("ark_ref")?.value).toBe("7k4m9x2p");
  });

  it("takes a username too", () => {
    expect(visit("https://tsionark.com/spot?ref=alice").cookies.get("ark_ref")?.value).toBe(
      "alice"
    );
  });

  it("lower-cases what it was given", () => {
    expect(visit("https://tsionark.com/spot?ref=7K4M9X2P").cookies.get("ark_ref")?.value).toBe(
      "7k4m9x2p"
    );
  });

  // The referral belongs to whoever brought this visitor first; a later link
  // must not take it off them.
  it("never overwrites a code the visitor already carries", () => {
    const res = visit("https://tsionark.com/spot?ref=7k4m9x2p", "alice");
    expect(res.cookies.get("ark_ref")).toBeUndefined();
    expect(res.headers.get("Location")).toBeNull();
  });

  it("stores nothing for a code that is neither kind", () => {
    const res = visit("https://tsionark.com/spot?ref=0x85178feb764f92a919ff49717d9b493aa4f55784");
    expect(res.cookies.get("ark_ref")).toBeUndefined();
  });

  // The matcher covers /api too, and a redirect there breaks the call rather
  // than crediting anyone. A referral arrives on a page somebody opened.
  it("never redirects an api request", () => {
    const res = visit("https://tsionark.com/api/kash/referrals/me?ref=7k4m9x2p");
    expect(res.headers.get("Location")).toBeNull();
    expect(res.cookies.get("ark_ref")).toBeUndefined();
  });

  it("leaves a page with no ref alone", () => {
    const res = visit("https://tsionark.com/spot");
    expect(res.headers.get("Location")).toBeNull();
    expect(res.cookies.get("ark_ref")).toBeUndefined();
  });
});

describe("middleware request-header preservation", () => {
  it("puts RSC headers Clerk omitted back on the override set", () => {
    const request = new NextRequest("https://tsionark.com/portfolio", {
      headers: {
        rsc: "1",
        "next-router-state-tree": "%5B%22%22%5D",
        accept: "*/*",
      },
    });
    const response = new Response(null);
    response.headers.set("x-middleware-override-headers", "accept");
    response.headers.set("x-middleware-request-accept", "*/*");

    restoreDroppedRequestHeaders(response, request);

    const overrides = response.headers.get("x-middleware-override-headers")?.split(",") ?? [];
    expect(overrides).toEqual(expect.arrayContaining(["rsc", "next-router-state-tree"]));
    expect(response.headers.get("x-middleware-request-rsc")).toBe("1");
    expect(response.headers.get("x-middleware-request-next-router-state-tree")).toBe(
      "%5B%22%22%5D"
    );
  });
});
