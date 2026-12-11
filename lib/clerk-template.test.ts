import { describe, expect, it, vi } from "vitest";
import { CLERK_JWT_TEMPLATE, getPlatformToken } from "./clerk-template";

const UID = "ffa9e1d5-4bd5-4d1c-ac3e-dac7c6bc9a3e";
const TEMPLATE_TOKEN = `h.${btoa(JSON.stringify({ uid: UID }))}.s`;
const PLAIN_TOKEN = `h.${btoa(JSON.stringify({ sub: "user_1" }))}.s`;

describe("getPlatformToken", () => {
  it("mints the token from the template that carries the uid", async () => {
    const getToken = vi.fn().mockResolvedValue(TEMPLATE_TOKEN);

    await expect(getPlatformToken(getToken)).resolves.toBe(TEMPLATE_TOKEN);
    expect(getToken).toHaveBeenCalledOnce();
    expect(getToken).toHaveBeenCalledWith({ template: CLERK_JWT_TEMPLATE });
  });

  it("passes skipCache through so a fresh claim is minted", async () => {
    const getToken = vi.fn().mockResolvedValue(TEMPLATE_TOKEN);

    await getPlatformToken(getToken, { skipCache: true });

    expect(getToken).toHaveBeenCalledWith({
      template: CLERK_JWT_TEMPLATE,
      skipCache: true,
    });
  });

  it("falls back to a plain session token when the instance has no template", async () => {
    const getToken = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(PLAIN_TOKEN);

    await expect(getPlatformToken(getToken)).resolves.toBe(PLAIN_TOKEN);
    expect(getToken).toHaveBeenNthCalledWith(1, { template: CLERK_JWT_TEMPLATE });
    expect(getToken).toHaveBeenNthCalledWith(2, {});
  });

  it("falls back when Clerk rejects the template instead of failing the session", async () => {
    const getToken = vi
      .fn()
      .mockRejectedValueOnce(new Error("template not found"))
      .mockResolvedValueOnce(PLAIN_TOKEN);

    await expect(getPlatformToken(getToken, { skipCache: true })).resolves.toBe(PLAIN_TOKEN);
    expect(getToken).toHaveBeenLastCalledWith({ skipCache: true });
  });

  it("stays null when Clerk has no session at all", async () => {
    const getToken = vi.fn().mockResolvedValue(null);

    await expect(getPlatformToken(getToken)).resolves.toBeNull();
  });
});
