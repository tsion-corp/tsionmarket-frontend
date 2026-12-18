import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WalletSecurityPrompt } from "./wallet-security-prompt";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) =>
    ({
      lockedTitle: "Your wallet is Protected",
      lockedCta: "unlock to transact",
      modalTitle: "Unlock your wallet",
      modalBody: "Your keys are encrypted securely on this device.",
      unlockButton: "Unlock wallet",
      unlocking: "Unlocking…",
      closeButton: "Close",
      transactionNote:
        "Your keys are encrypted securely on this device. Unlock your wallet to approve transactions.",
    })[key],
}));

describe("WalletSecurityPrompt", () => {
  it("opens the unlock modal and invokes the provider callback", async () => {
    const onUnlock = vi.fn().mockResolvedValue(undefined);
    render(<WalletSecurityPrompt onUnlock={onUnlock} />);

    fireEvent.click(screen.getByRole("button", { name: /your wallet is protected/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Unlock wallet" }));
    await vi.waitFor(() => expect(onUnlock).toHaveBeenCalledOnce());
  });

  it("can close without invoking unlock", async () => {
    const onUnlock = vi.fn();
    render(<WalletSecurityPrompt onUnlock={onUnlock} />);

    fireEvent.click(screen.getByRole("button", { name: /your wallet is protected/i }));
    const buttons = screen.getByRole("dialog").querySelectorAll("button");
    fireEvent.click(buttons[2]!);

    expect(onUnlock).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
