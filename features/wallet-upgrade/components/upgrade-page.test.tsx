import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { walletUpgradeConfig } from "@/lib/wallet-upgrade/environment";
import { waitForMappedSessionToken } from "@/lib/clerk-session-refresh";
import { getUpgradeStatus } from "../lib/api";
import { useWalletState } from "./wallet-panel";
import { UpgradePage } from "./upgrade-page";

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    userId: "user_clerk",
    getToken: async () => null,
  }),
  useUser: () => ({ user: null }),
  useClerk: () => ({ signOut: vi.fn() }),
  UserButton: () => null,
}));
vi.mock("decane-connect-kit", () => ({
  useSocialAuth: () => ({ disconnect: async () => undefined }),
}));
vi.mock("@/lib/clerk-session-refresh", () => ({ waitForMappedSessionToken: vi.fn() }));
vi.mock("../lib/wallet-flow", () => ({
  addressesOf: () => [{ family: "evm", address: "0xabc0000000000000000000000000000000000001" }],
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
vi.mock("./wallet-panel", () => ({ WalletPanel: () => null, useWalletState: vi.fn(() => ({})) }));
vi.mock("../lib/api", () => ({
  UPGRADE_STATUS_KEY: ["walletUpgradeStatus"],
  getUpgradeStatus: vi.fn(),
  linkAccounts: vi.fn(),
  provisionAccount: vi.fn(),
}));

const assign = vi.fn();

beforeEach(() => {
  vi.mocked(getUpgradeStatus).mockReset();
  vi.mocked(useWalletState)
    .mockReset()
    .mockReturnValue({} as never);
  vi.mocked(waitForMappedSessionToken).mockReset();
  assign.mockReset();
  vi.stubGlobal("location", { assign });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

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

it("offers a button that takes the person back to the platform when the upgrade is done", async () => {
  vi.mocked(getUpgradeStatus).mockResolvedValue({
    uid: "platform-user",
    legacy: null,
    linked: true,
    method: "new_user",
  });
  vi.mocked(useWalletState).mockReturnValue({
    data: { kind: "unlocked", deviceEnrolled: true, wallet: { walletId: "wallet-1" } },
  } as never);
  vi.mocked(waitForMappedSessionToken)
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ token: "fresh-token", uid: "platform-user" });

  const config = walletUpgradeConfig({
    auth: "clerk",
    deployEnv: "production",
    clerkPublishableKey: "pk_live_key",
    enabled: "true",
    linkService: "true",
    cryptoBackend: "true",
    moveFunds: "true",
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UpgradePage config={config} />
    </QueryClientProvider>
  );

  const button = await screen.findByRole("button", { name: /Go to your portfolio/i });
  expect(screen.getByRole("status").textContent).toMatch(/Head back to enjoy the platform/i);
  fireEvent.click(button);
  await waitFor(() => expect(assign).toHaveBeenCalledWith("/portfolio"));
});
