import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CLERK_JWT_TEMPLATE } from "@/lib/clerk-template";
import { ClerkTokenBridge } from "./clerk-token-bridge";

const state = vi.hoisted(() => ({
  getToken: vi.fn(),
  registerClerkTokenSource: vi.fn(),
  setClerkSession: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, getToken: state.getToken }),
  useClerk: () => ({ signOut: state.signOut }),
  useUser: () => ({ user: null }),
}));
vi.mock("@/lib/auth-token", () => ({
  registerClerkTokenSource: state.registerClerkTokenSource,
}));
vi.mock("@/lib/clerk-session", () => ({ setClerkSession: state.setClerkSession }));
vi.mock("@/lib/display-profile", () => ({ rememberDisplayProfile: vi.fn() }));

const UID = "ffa9e1d5-4bd5-4d1c-ac3e-dac7c6bc9a3e";
const TOKEN = `h.${btoa(JSON.stringify({ uid: UID }))}.s`;

beforeEach(() => {
  state.getToken.mockReset().mockResolvedValue(TOKEN);
  state.registerClerkTokenSource.mockReset();
  state.setClerkSession.mockReset();
  state.signOut.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

it("publishes a token minted from the template that carries the platform uid", async () => {
  render(<ClerkTokenBridge />);

  await waitFor(() =>
    expect(state.getToken).toHaveBeenCalledWith({ template: CLERK_JWT_TEMPLATE })
  );
  await waitFor(() =>
    expect(state.setClerkSession).toHaveBeenCalledWith(
      expect.objectContaining({ loaded: true, uid: UID })
    )
  );

  const source = state.registerClerkTokenSource.mock.calls.find(
    ([registered]) => typeof registered === "function"
  )?.[0] as (() => string | null) | undefined;
  expect(source?.()).toBe(TOKEN);
});

it("never publishes an expired token handed back by the SDK cache", async () => {
  const expired = `h.${btoa(JSON.stringify({ uid: UID, exp: Math.floor(Date.now() / 1000) - 120 }))}.s`;
  state.getToken.mockResolvedValue(expired);
  render(<ClerkTokenBridge />);

  await waitFor(() => expect(state.getToken).toHaveBeenCalled());
  await waitFor(() =>
    expect(state.setClerkSession).toHaveBeenCalledWith(
      expect.objectContaining({ loaded: true, uid: null, signOut: null })
    )
  );

  const source = state.registerClerkTokenSource.mock.calls.find(
    ([registered]) => typeof registered === "function"
  )?.[0] as (() => string | null) | undefined;
  expect(source?.()).toBeNull();
});

it("stops serving a cached token from the source once it expires", async () => {
  const now = Date.now();
  const exp = Math.floor(now / 1000) + 30;
  const soon = `h.${btoa(JSON.stringify({ uid: UID, exp }))}.s`;
  state.getToken.mockResolvedValue(soon);
  render(<ClerkTokenBridge />);

  const source = () =>
    state.registerClerkTokenSource.mock.calls.find(
      ([registered]) => typeof registered === "function"
    )?.[0] as (() => string | null) | undefined;
  await waitFor(() => expect(source()?.()).toBe(soon));

  vi.spyOn(Date, "now").mockReturnValue((exp + 1) * 1000);
  expect(source()?.()).toBeNull();
});
