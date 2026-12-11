import { describe, expect, it, vi } from "vitest";
import { waitForMappedSessionToken } from "./clerk-session-refresh";

function token(uid?: string): string {
  return `header.${btoa(JSON.stringify(uid ? { uid } : {}))}.signature`;
}

describe("waitForMappedSessionToken", () => {
  it("forces refreshes until the newly linked uid is visible", async () => {
    const getToken = vi
      .fn()
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(token("platform-user"));
    await expect(waitForMappedSessionToken(getToken, 4, 0)).resolves.toEqual({
      token: token("platform-user"),
      uid: "platform-user",
    });
    expect(getToken).toHaveBeenCalledTimes(3);
    expect(getToken).toHaveBeenCalledWith({ skipCache: true });
  });

  it("does not switch identity while every refreshed token is unmapped", async () => {
    const getToken = vi.fn().mockResolvedValue(token());
    await expect(waitForMappedSessionToken(getToken, 3, 0)).resolves.toBeNull();
    expect(getToken).toHaveBeenCalledTimes(3);
  });

  it("keeps trying after a transient refresh failure", async () => {
    const getToken = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(token("platform-user"));
    await expect(waitForMappedSessionToken(getToken, 2, 0)).resolves.toEqual({
      token: token("platform-user"),
      uid: "platform-user",
    });
  });
});
