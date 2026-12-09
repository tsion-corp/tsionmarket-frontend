import { describe, expect, it } from "vitest";
import { decodeClerkUserId } from "@/lib/clerk-user-id";

function tokenWith(payload: Record<string, unknown>): string {
  const body = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_");
  return `header.${body}.signature`;
}

describe("decodeClerkUserId", () => {
  it("reads the platform uid claim, not Clerk's sub", () => {
    const token = tokenWith({ sub: "user_2abc", uid: "6f1d2c1e-9c7a-4b7e" });
    expect(decodeClerkUserId(token)).toBe("6f1d2c1e-9c7a-4b7e");
  });

  it("returns null for an unmapped session (no uid yet)", () => {
    expect(decodeClerkUserId(tokenWith({ sub: "user_2abc" }))).toBeNull();
    expect(decodeClerkUserId(tokenWith({ sub: "user_2abc", uid: "" }))).toBeNull();
    expect(decodeClerkUserId(tokenWith({ uid: 42 }))).toBeNull();
  });

  it("returns null for garbage", () => {
    expect(decodeClerkUserId("not-a-jwt")).toBeNull();
    expect(decodeClerkUserId("")).toBeNull();
  });
});
