import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const config = vi.fn();

vi.mock("@/lib/wallet-upgrade/environment", () => ({
  readUpgradeEnv: () => ({}),
  walletUpgradeConfig: () => config(),
}));
vi.mock("@/features/migrate/hooks/use-offer-migration", () => ({
  useOfferMigrationState: () => ({ offer: false, deciding: false }),
}));
vi.mock("@/features/migrate/components/migration-gate", () => ({
  MigrationGate: () => <div data-testid="legacy-gate" />,
}));
vi.mock("@/features/migrate/components/upgrade-skeleton", () => ({
  UpgradeSkeleton: () => <div data-testid="skeleton" />,
}));
vi.mock("@/components/layout/migration-adapters", () => ({ MIGRATION_ADAPTERS: [] }));

describe("MigrationGateHost", () => {
  beforeEach(() => config.mockReset());

  it("does not mount the old Privy → Decane gate once the wallet upgrade is live", async () => {
    config.mockReturnValue({ enabled: true });
    const { MigrationGateHost } = await import("./migration-gate-host");
    render(<MigrationGateHost />);
    expect(screen.queryByTestId("legacy-gate")).not.toBeInTheDocument();
  });

  it("still mounts the old gate when the wallet upgrade is switched off", async () => {
    config.mockReturnValue({ enabled: false, blockedReason: null });
    const { MigrationGateHost } = await import("./migration-gate-host");
    render(<MigrationGateHost />);
    expect(screen.getByTestId("legacy-gate")).toBeInTheDocument();
  });
});
