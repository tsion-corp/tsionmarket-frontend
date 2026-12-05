import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { NavItem } from "@/components/layout/nav-items";
import type { SectionId } from "@/lib/sections";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

// The dome animates each icon to its seat and cross-fades the label; the stub
// folds the animated values into the element's own style so a test can read
// where a seat landed, passes every motion tag straight through, and renders
// AnimatePresence as a plain fragment.
vi.mock("motion/react", () => {
  const strip = (props: Record<string, unknown>) => {
    const dom = { ...props };
    // Motion-only props; on a plain element React would flag them as unknown
    // attributes, so they are dropped rather than forwarded.
    delete dom.initial;
    delete dom.exit;
    delete dom.transition;
    return dom;
  };
  type MotionProps = {
    animate?: React.CSSProperties;
    style?: React.CSSProperties;
    [key: string]: unknown;
  };
  return {
    motion: {
      div: ({ animate, style, ...props }: MotionProps) => (
        <div {...strip(props)} style={{ ...style, ...animate }} />
      ),
      span: ({ animate, style, ...props }: MotionProps) => (
        <span {...strip(props)} style={{ ...style, ...animate }} />
      ),
      button: ({ animate, style, ...props }: MotionProps) => (
        <button {...strip(props)} style={{ ...style, ...animate }} />
      ),
    },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

vi.mock("@/lib/market-square", () => ({
  marketSquareHref: () => "https://square.example",
}));

const { CurvedTabBar } = await import("./curved-tab-bar");

// Stands in for buildNav's output. The mobile dock owns its primary actions,
// while the shell still supplies the full desktop/sidebar navigation separately.
const NAV: NavItem[] = [
  { id: "portfolio", label: "Portfolio", icon: () => null },
  { id: "spot", label: "Spot", icon: () => null },
  { id: "casino", label: "Casino", icon: () => null },
  { id: "activity", label: "Activity", icon: () => null },
  { id: "meme", label: "Memecoins", icon: () => null },
];

function renderBar(onNavigate = vi.fn(), activeSection: SectionId = "portfolio") {
  const { container } = render(
    <CurvedTabBar
      items={NAV}
      activeSection={activeSection}
      onNavigate={onNavigate}
      onOpenMenu={vi.fn()}
    />
  );
  return { onNavigate, container };
}

beforeEach(() => {
  router.push.mockClear();
});

describe("CurvedTabBar", () => {
  it("draws five seats over the dome", () => {
    renderBar();
    expect(screen.getAllByRole("button")).toHaveLength(5);
  });

  it("shows Overview, Portfolio, Trade, Arkade and Menu", () => {
    renderBar();
    expect(screen.getByRole("button", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Portfolio" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trade" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Arkade" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
  });

  it("navigates Overview and Portfolio through the shell dispatcher", () => {
    const { onNavigate } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.click(screen.getByRole("button", { name: "Portfolio" }));
    expect(onNavigate.mock.calls.map((call) => call[0])).toEqual(["overview", "portfolio"]);
  });

  it("opens the Trade launcher with the four trading destinations", () => {
    const { onNavigate } = renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Trade" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Spot" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leverage trading" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Real assets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Memecoins" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Spot" }));
    expect(onNavigate).toHaveBeenCalledWith("spot");
  });

  it("keeps Trade in the centre seat and marks the active destination", () => {
    const home = within(renderBar(vi.fn(), "portfolio").container).getByRole("button", {
      name: "Portfolio",
    });
    expect(home).toHaveAttribute("aria-current", "page");
    expect(home.style.left).toBe("32.3%");

    const trade = within(renderBar(vi.fn(), "casino").container).getByRole("button", {
      name: "Trade",
    });
    expect(trade.style.left).toBe("50%");
    expect(trade.style.top).toBe("30%");

    const arkade = within(renderBar(vi.fn(), "casino").container).getByRole("button", {
      name: "Arkade",
    });
    expect(arkade).toHaveAttribute("aria-current", "page");
  });

  it("names the active section under the dock", () => {
    renderBar(vi.fn(), "casino");
    expect(screen.getByText("Arkade")).toBeInTheDocument();
  });

  it("marks Trade for a trade destination", () => {
    const { container } = renderBar(vi.fn(), "meme");
    expect(container.querySelector('[aria-current="page"]')).toHaveAccessibleName("Trade");
  });

  it("opens the existing mobile sidebar from Menu", () => {
    const onOpenMenu = vi.fn();
    render(
      <CurvedTabBar
        items={NAV}
        activeSection="portfolio"
        onNavigate={vi.fn()}
        onOpenMenu={onOpenMenu}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(onOpenMenu).toHaveBeenCalledOnce();
  });
});
