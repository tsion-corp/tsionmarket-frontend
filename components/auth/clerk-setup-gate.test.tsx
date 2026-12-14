import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CLERK_JWT_TEMPLATE } from "@/lib/clerk-template";
import { ClerkSetupGate } from "./clerk-setup-gate";

const state = vi.hoisted(() => ({
  pathname: "/portfolio",
  uid: null as string | null,
  replace: vi.fn(),
  getToken: vi.fn(),
  registerClerkTokenSource: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    sessionClaims: { uid: state.uid },
    getToken: state.getToken,
  }),
  useClerk: () => ({ signOut: vi.fn() }),
}));
vi.mock("@/lib/auth-token", () => ({
  registerClerkTokenSource: state.registerClerkTokenSource,
}));

beforeEach(() => {
  state.pathname = "/portfolio";
  state.uid = null;
  state.replace.mockClear();
  state.getToken.mockReset().mockResolvedValue(null);
  state.registerClerkTokenSource.mockReset();
});
afterEach(cleanup);

it("checks for the platform uid on the template that carries it", async () => {
  render(<ClerkSetupGate>Portfolio</ClerkSetupGate>);
  expect(screen.getByRole("dialog")).toBeTruthy();
  // The page behind the check must not mount. Its queries would run under a
  // session with no platform uid, and the wallet routes refuse those.
  expect(screen.queryByText("Portfolio")).toBeNull();
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith("/upgrade"));
  expect(screen.queryByText("Portfolio")).toBeNull();
  expect(state.getToken).toHaveBeenCalledWith({
    template: CLERK_JWT_TEMPLATE,
    skipCache: true,
  });
});

it("renders the page once the redirect lands on the setup route", () => {
  state.pathname = "/portfolio";
  const { rerender } = render(<ClerkSetupGate>Portfolio</ClerkSetupGate>);
  expect(screen.queryByText("Portfolio")).toBeNull();
  state.pathname = "/upgrade";
  rerender(<ClerkSetupGate>Portfolio</ClerkSetupGate>);
  expect(screen.getByText("Portfolio")).toBeTruthy();
});

it("keeps a mapped user on the portfolio", () => {
  state.uid = "platform-user";
  render(<ClerkSetupGate>Portfolio</ClerkSetupGate>);
  expect(screen.getByText("Portfolio")).toBeTruthy();
  expect(state.replace).not.toHaveBeenCalled();
});

it("lets an unmapped user complete setup without redirecting again", () => {
  state.pathname = "/upgrade";
  render(<ClerkSetupGate>Setup</ClerkSetupGate>);
  expect(screen.getByText("Setup")).toBeTruthy();
  expect(state.replace).not.toHaveBeenCalled();
});

it("does not replace the refreshing token source with its captured token", async () => {
  const uid = "ffa9e1d5-4bd5-4d1c-ac3e-dac7c6bc9a3e";
  const mapped = `h.${btoa(JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + 60 }))}.s`;
  state.getToken.mockResolvedValue(mapped);

  render(<ClerkSetupGate>Portfolio</ClerkSetupGate>);

  await waitFor(() => expect(screen.getByText("Portfolio")).toBeTruthy());
  expect(state.registerClerkTokenSource).not.toHaveBeenCalled();
});
