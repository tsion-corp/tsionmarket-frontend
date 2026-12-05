import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AccountPopover } from "./account-popover";
import {
  resetMigrationRequest,
  useMigrationRequest,
} from "@/features/migrate/lib/migration-card-store";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

const mockLogout = vi.fn();
const mockPush = vi.fn();
const mockLinkWithPasskey = vi.fn();

// The popover reads the session through the Decane-backed seam and the kit's
// own hooks (passkey linking), replacing Privy's usePrivy/useLogout/useLinkWithPasskey.
vi.mock("@/hooks/use-auth-session", () => ({
  useAuthSession: () => ({
    ready: true,
    authenticated: true,
    evmAddress: "0x0000000000000000000000000000000000000001",
    solanaAddress: null,
    profile: { name: "Test User", email: "test@example.com", avatarSeed: "did:privy:test" },
    logout: mockLogout,
  }),
}));

// The name the shell shows is the Ark ID when the wallet has one. The lookup
// behind it needs a query client; these tests are about the chrome, so the
// answer is stubbed and one test flips it.
const arkName = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("@/hooks/use-ark-name", () => ({
  useArkName: () => arkName.value,
}));

vi.mock("decane-connect-kit", () => ({
  useSocialAuth: () => ({ canUsePasskey: false }),
  useSocialWallet: () => ({ addPasskey: mockLinkWithPasskey }),
}));

// The migration door needs a query client and the whole venue-adapter graph;
// neither is what this test is about.
// Deep-imported now, not through the @/features/migrate barrel: that barrel
// re-exports UpdateBalanceButton, which mounts the whole Privy SDK, and this
// popover renders on every signed-in route.
vi.mock("@/features/migrate/components/move-old-money-entry", () => ({
  MoveOldMoneyButton: ({ onClick, href }: { onClick?: () => void; href?: string }) =>
    href ? <a href={href}>open-migration</a> : <button onClick={onClick}>open-migration</button>,
}));
vi.mock("@/components/layout/modals/wallet-addresses", () => ({
  WalletAddresses: () => <div data-testid="wallet-addresses" />,
}));
vi.mock("@/components/layout/migration-adapters", () => ({
  MIGRATION_ADAPTERS: [],
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/features/referrals", () => ({
  InviteFriendsModal: () => null,
}));

describe("AccountPopover", () => {
  it("renders nothing when closed", () => {
    const triggerRef = { current: document.createElement("button") };
    render(<AccountPopover open={false} onClose={() => {}} triggerRef={triggerRef} />);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("renders popover menu with user info and actions when open", () => {
    const triggerRef = { current: document.createElement("button") };
    render(<AccountPopover open={true} onClose={() => {}} triggerRef={triggerRef} />);

    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /signOut/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /inviteFriends/i })).toBeInTheDocument();
  });

  it("names the account by its Ark ID when the wallet holds one, email unchanged", () => {
    arkName.value = "signor.ark";
    const triggerRef = { current: document.createElement("button") };
    try {
      render(<AccountPopover open={true} onClose={() => {}} triggerRef={triggerRef} />);
      expect(screen.getByText("signor.ark")).toBeInTheDocument();
      expect(screen.queryByText("Test User")).toBeNull();
      expect(screen.getByText("test@example.com")).toBeInTheDocument();
    } finally {
      arkName.value = null;
    }
  });

  it("calls logout when sign out is clicked", async () => {
    const onClose = vi.fn();
    const triggerRef = { current: document.createElement("button") };
    render(<AccountPopover open={true} onClose={onClose} triggerRef={triggerRef} />);

    fireEvent.click(screen.getByRole("menuitem", { name: /signOut/i }));
    expect(mockLogout).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    // Pages are open without a session, so signing out stays on the page.
    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("closes when Escape key is pressed", () => {
    const onClose = vi.fn();
    const triggerRef = { current: document.createElement("button") };
    render(<AccountPopover open={true} onClose={onClose} triggerRef={triggerRef} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("stays mounted across an open/close cycle so it can play its exit animation", async () => {
    // The component must never early-return null on `open`: AnimatePresence
    // needs to see the closing render to play an exit frame, and an early
    // unmount skips straight past it. This asserts the component itself
    // reaches its own return regardless of `open`, and that the menu is
    // eventually removed once the exit completes.
    const triggerRef = { current: document.createElement("button") };
    const { rerender } = render(
      <AccountPopover open={true} onClose={() => {}} triggerRef={triggerRef} />
    );
    expect(screen.getByRole("menu")).toBeInTheDocument();

    rerender(<AccountPopover open={false} onClose={() => {}} triggerRef={triggerRef} />);
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });
});

function Request() {
  const request = useMigrationRequest();
  return <div data-testid="request">{request ? request.entry : "none"}</div>;
}

afterEach(() => resetMigrationRequest());

describe("the migration row", () => {
  // With the wallet upgrade live, the account menu must open the NEW flow
  // (legacy Decane wallet → crypto-wallet), not the retired Privy sheet.
  it("links to the new legacy-wallet flow when the wallet upgrade is live", () => {
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_AUTH", "decane");
    const triggerRef = { current: null };
    render(
      <>
        <AccountPopover open={true} onClose={() => {}} triggerRef={triggerRef} />
        <Request />
      </>
    );
    const row = screen.getByText("open-migration");
    expect(row.closest("a")).toHaveAttribute("href", "/legacy-wallet");
    expect(screen.getByTestId("request")).not.toHaveTextContent("account_modal");
    vi.unstubAllEnvs();
  });

  it("still opens the old sheet when the wallet upgrade is switched off", () => {
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_ENABLED", "false");
    const triggerRef = { current: null };
    render(
      <>
        <AccountPopover open={true} onClose={() => {}} triggerRef={triggerRef} />
        <Request />
      </>
    );
    fireEvent.click(screen.getByText("open-migration"));
    expect(screen.getByTestId("request")).toHaveTextContent("account_modal");
    vi.unstubAllEnvs();
  });
});
