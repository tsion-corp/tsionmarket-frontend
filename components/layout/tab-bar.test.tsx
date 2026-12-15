import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SectionId } from "@/lib/sections";

const { TabBar } = await import("./tab-bar");

// Stands in for buildNav's output: the bar uses it for active-section context.
function renderBar(
  onNavigate = vi.fn(),
  activeSection: SectionId = "portfolio",
  onOpenMenu = vi.fn()
) {
  const { container } = render(
    <TabBar activeSection={activeSection} onNavigate={onNavigate} onOpenMenu={onOpenMenu} />
  );
  return { onNavigate, onOpenMenu, container };
}

describe("TabBar", () => {
  it("renders five fixed destinations", () => {
    renderBar();
    expect(screen.getAllByRole("button")).toHaveLength(5);
  });

  it("opens the trade chooser and routes the selected market", async () => {
    const { onNavigate } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Trade" }));
    expect(screen.getByRole("dialog", { name: "Choose a market" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Leverage trading/ }));
    expect(onNavigate).toHaveBeenCalledWith("perps");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens the mobile menu", () => {
    const { onNavigate, onOpenMenu } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(onOpenMenu).toHaveBeenCalledOnce();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("routes portfolio, prediction and Arkade through onNavigate", () => {
    const { onNavigate } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Portfolio" }));
    fireEvent.click(screen.getByRole("button", { name: "Prediction" }));
    fireEvent.click(screen.getByRole("button", { name: "Arkade" }));
    expect(onNavigate.mock.calls.map((c) => c[0])).toEqual([
      "portfolio",
      "prediction",
      "casino",
    ]);
  });

  it("marks the active section's tab current and no other", () => {
    renderBar(vi.fn(), "casino");
    expect(screen.getByRole("button", { name: "Arkade" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Portfolio" })).not.toHaveAttribute("aria-current");
    cleanup();
    renderBar(vi.fn(), "prediction");
    expect(screen.getByRole("button", { name: "Prediction" })).toHaveAttribute(
      "aria-current",
      "page"
    );
  });

  it("marks no tab current where no tab owns the page", () => {
    renderBar(vi.fn(), "meme");
    expect(screen.queryByRole("button", { current: "page" })).toBeNull();
  });

  it("offers Portfolio, Prediction, Trade, Arkade and Menu without Overview", () => {
    renderBar();
    for (const label of ["Portfolio", "Prediction", "Trade", "Arkade", "Menu"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "Overview" })).toBeNull();
  });
});
