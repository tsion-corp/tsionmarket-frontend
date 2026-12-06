"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ModalShell } from "@/components/ui/modal-shell";
import type { NavItem } from "@/components/layout/nav-items";
import type { SectionId } from "@/lib/sections";

type IconProps = { size?: number };

function HomeIcon() {
  return (
    <span aria-hidden className="text-[22px] leading-none">
      ⌂
    </span>
  );
}

function PortfolioIcon({ size = 24 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 19V5m0 14h16M8 16v-5m4 5V7m4 9v-8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CasinoIcon({ size = 24 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="6" width="16" height="12" rx="4" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="M9 10v4m-2-2h4m4-2h.01M17 14h.01"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MenuIcon({ size = 24 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M4 12h16M4 17h16"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TradeIcon({ size = 24 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 17 9 13l3 3 7-8M15 8h4v4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const SEATS = [
  { x: 15.0, y: 74 },
  { x: 32.3, y: 46 },
  { x: 50.0, y: 30 },
  { x: 71.4, y: 46 },
  { x: 86.8, y: 78 },
] as const;

const DEFAULT_LABELS = {
  overview: "Overview",
  portfolio: "Portfolio",
  trade: "Trade",
  arkade: "Arkade",
  menu: "Menu",
  tradeTitle: "Choose a market",
  tradeBody: "Select where you want to trade.",
  spot: "Spot",
  leverage: "Leverage trading",
  realAssets: "Real assets",
  memecoins: "Memecoins",
};

type MobileLabels = Partial<typeof DEFAULT_LABELS>;

interface CurvedTabBarProps {
  items: NavItem[];
  activeSection: SectionId;
  onNavigate: (id: SectionId) => void;
  onOpenMenu?: () => void;
  labels?: MobileLabels;
}

/** Fixed mobile primary navigation. Trade stays centered and opens the market launcher. */
export function CurvedTabBar({ activeSection, onNavigate, onOpenMenu, labels }: CurvedTabBarProps) {
  const reduce = useReducedMotion();
  const [tradeOpen, setTradeOpen] = useState(false);
  const copy = { ...DEFAULT_LABELS, ...labels };
  const tabs = [
    { key: "overview", label: copy.overview, section: "overview" as SectionId, Icon: HomeIcon },
    {
      key: "portfolio",
      label: copy.portfolio,
      section: "portfolio" as SectionId,
      Icon: PortfolioIcon,
    },
    { key: "trade", label: copy.trade, Icon: TradeIcon },
    { key: "casino", label: copy.arkade, section: "casino" as SectionId, Icon: CasinoIcon },
    { key: "menu", label: copy.menu, Icon: MenuIcon },
  ] as const;
  const activeKey =
    tabs.find((tab) => "section" in tab && tab.section === activeSection)?.key ??
    (["spot", "perps", "rwa", "meme"].includes(activeSection) ? "trade" : undefined);
  const activeLabel = activeKey ? tabs.find((tab) => tab.key === activeKey)?.label : undefined;
  const spring = reduce
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 320, damping: 30 };

  return (
    <div className="pointer-events-none fixed bottom-0 left-0 z-90 w-screen md:hidden">
      <div className="relative w-screen" style={{ aspectRatio: "402 / 90" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/nav/dome-bg.svg" alt="" className="absolute inset-0 h-full w-full select-none" />
        {activeLabel ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/nav/glow.svg"
              alt=""
              className="pointer-events-none absolute top-[63%] left-1/2 w-[21.5%] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_6px_rgba(216,188,255,0.45)] select-none"
            />
            <AnimatePresence mode="wait">
              <motion.span
                key={activeLabel}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="pointer-events-none absolute top-[83%] left-1/2 -translate-x-1/2 -translate-y-1/2 font-serif text-[12px] font-semibold tracking-[-0.36px] whitespace-nowrap text-white"
              >
                {activeLabel}
              </motion.span>
            </AnimatePresence>
          </>
        ) : null}

        <nav aria-label="Primary" className="absolute inset-0">
          {tabs.map((tab, index) => {
            const seat = SEATS[index];
            const centred = tab.key === "trade";
            return (
              <motion.button
                key={tab.key}
                type="button"
                onClick={() => {
                  if (tab.key === "trade") setTradeOpen(true);
                  else if (tab.key === "menu") onOpenMenu?.();
                  else if ("section" in tab) onNavigate(tab.section);
                }}
                aria-label={tab.label}
                aria-expanded={tab.key === "trade" ? tradeOpen : undefined}
                aria-controls={tab.key === "trade" ? "mobile-trade-launcher" : undefined}
                aria-current={activeKey === tab.key ? "page" : undefined}
                initial={false}
                animate={{ left: `${seat.x}%`, top: `${seat.y}%` }}
                transition={spring}
                className={`pointer-events-auto absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center ${centred || activeKey === tab.key ? "text-white" : "text-white/50"}`}
              >
                <tab.Icon size={centred ? 28 : 23} />
              </motion.button>
            );
          })}
        </nav>
      </div>

      <ModalShell open={tradeOpen} onClose={() => setTradeOpen(false)}>
        <div id="mobile-trade-launcher" role="document" className="pt-2">
          <h2 className="font-serif text-xl font-semibold text-white">{copy.tradeTitle}</h2>
          <p className="mt-1 text-sm text-white/60">{copy.tradeBody}</p>
          <div className="mt-5 grid gap-2">
            {[
              [copy.spot, "spot"],
              [copy.leverage, "perps"],
              [copy.realAssets, "rwa"],
              [copy.memecoins, "meme"],
            ].map(([label, section]) => (
              <button
                key={section}
                type="button"
                className="flex min-h-12 items-center justify-between rounded-2xl border border-white/10 bg-white/6 px-4 text-left text-sm font-medium text-white transition-colors hover:bg-white/12"
                onClick={() => {
                  setTradeOpen(false);
                  onNavigate(section as SectionId);
                }}
              >
                {label}
                <span aria-hidden className="text-white/45">
                  →
                </span>
              </button>
            ))}
          </div>
        </div>
      </ModalShell>
    </div>
  );
}
