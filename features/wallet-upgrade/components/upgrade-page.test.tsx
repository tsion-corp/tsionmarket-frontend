import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { walletUpgradeConfig } from "@/lib/wallet-upgrade/environment";
import { getUpgradeStatus } from "../lib/api";
import { UpgradePage } from "./upgrade-page";

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user_clerk" }),
  useUser: () => ({ user: null }),
  UserButton: () => null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/layout/app-chrome", () => ({
  AppChromeProvider: ({ children }: { children: React.ReactNode }) => children,
  useAppChrome: () => ({ nav: [] }),
}));
vi.mock("@/components/layout/sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/layout/tab-bar", () => ({ TabBar: () => null }));
vi.mock("@/hooks/use-app-navigate", () => ({ useAppNavigate: () => vi.fn() }));
vi.mock("../hooks/use-decane-account", () => ({
  useDecaneAccount: () => ({ authenticated: false }),
}));
vi.mock("../hooks/use-move-funds", () => ({ useMoveScan: () => ({}) }));
vi.mock("./wallet-panel", () => ({ useWalletState: () => ({}) }));
vi.mock("../lib/api", () => ({
  UPGRADE_STATUS_KEY: ["walletUpgradeStatus"],
  getUpgradeStatus: vi.fn(),
  linkAccounts: vi.fn(),
  provisionAccount: vi.fn(),
}));

it("retries a failed account lookup before offering a Decane wallet or a fresh account", async () => {
  vi.mocked(getUpgradeStatus)
    .mockRejectedValueOnce(new Error("Service unavailable"))
    .mockResolvedValueOnce({
      uid: null,
      legacy: null,
      linked: false,
      method: null,
    });
  const config = walletUpgradeConfig({
    auth: "clerk",
    deployEnv: "development",
    clerkPublishableKey: "pk_test_key",
    enabled: "true",
    linkService: "true",
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UpgradePage config={config} />
    </QueryClientProvider>
  );
  const retry = await screen.findByRole("button", { name: "Retry account check" });
  expect(screen.queryByRole("button", { name: /Decane/i })).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Upgrade progress" })).toBeNull();
  fireEvent.click(retry);
  expect(
    await screen.findByRole("button", {
      name: /I’ve used Ark before.*already upgraded your wallet/i,
    })
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: /new here/ })).toBeTruthy();
});
