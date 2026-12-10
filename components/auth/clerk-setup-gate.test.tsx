import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ClerkSetupGate } from "./clerk-setup-gate";

const state = vi.hoisted(() => ({
  pathname: "/portfolio",
  uid: null as string | null,
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, sessionClaims: { uid: state.uid } }),
}));

beforeEach(() => {
  state.pathname = "/portfolio";
  state.uid = null;
  state.replace.mockClear();
});
afterEach(cleanup);

it("takes an unmapped Clerk user directly to setup before showing signed-out actions", () => {
  render(<ClerkSetupGate>Portfolio</ClerkSetupGate>);
  expect(screen.queryByText("Portfolio")).toBeNull();
  expect(state.replace).toHaveBeenCalledWith("/upgrade");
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
