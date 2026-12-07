"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CandlestickChart, Gauge, Landmark, Rocket, X } from "lucide-react";
import { guardNavigation } from "@/lib/navigation-guard";
import { BriefcaseIcon, DiceIcon, GridIcon } from "@/components/ui/icons";
import type { SectionId } from "@/lib/sections";

type IconProps = { size?: number };
type Tab = {
  key: "overview" | "portfolio" | "trade" | "casino" | "menu";
  label: string;
  section?: SectionId;
  Icon: (props: IconProps) => React.ReactElement;
};

function MenuIcon({ size = 24 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 7h16M4 12h16M4 17h16"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TradeLogoIcon({ size = 25 }: IconProps) {
  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-full"
      style={{ width: size, height: size }}
    >
      <Image
        src="/icons/icon-maskable-512.png"
        alt=""
        fill
        sizes={`${size}px`}
        className="object-cover"
      />
    </span>
  );
}

function SpotOptionIcon({ size = 20 }: IconProps) {
  return <CandlestickChart size={size} strokeWidth={1.8} />;
}

function LeverageOptionIcon({ size = 20 }: IconProps) {
  return <Gauge size={size} strokeWidth={1.8} />;
}

function RealAssetOptionIcon({ size = 20 }: IconProps) {
  return <Landmark size={size} strokeWidth={1.8} />;
}

function MemeOptionIcon({ size = 20 }: IconProps) {
  return <Rocket size={size} strokeWidth={1.8} />;
}

const TABS: Tab[] = [
  { key: "overview", label: "Overview", section: "portfolio", Icon: GridIcon },
  { key: "portfolio", label: "Portfolio", section: "portfolio", Icon: BriefcaseIcon },
  { key: "trade", label: "Trade", Icon: TradeLogoIcon },
  { key: "casino", label: "Arkade", section: "casino", Icon: DiceIcon },
  { key: "menu", label: "Menu", Icon: MenuIcon },
];

const TRADE_OPTIONS: Array<{
  id: SectionId;
  label: string;
  description: string;
  Icon: (props: IconProps) => React.ReactElement;
}> = [
  { id: "spot", label: "Spot", description: "Buy and sell crypto", Icon: SpotOptionIcon },
  {
    id: "perps",
    label: "Leverage trading",
    description: "Trade perpetual markets",
    Icon: LeverageOptionIcon,
  },
  {
    id: "rwa",
    label: "Real assets",
    description: "Explore tokenised assets",
    Icon: RealAssetOptionIcon,
  },
  { id: "meme", label: "Meme coins", description: "Trade the latest memes", Icon: MemeOptionIcon },
];

interface TabBarProps {
  activeSection: SectionId;
  onNavigate: (id: SectionId) => void;
  onOpenMenu?: () => void;
}

/** The mobile-only primary bar. Desktop navigation remains in the sidebar. */
export function TabBar({ activeSection, onNavigate, onOpenMenu }: TabBarProps) {
  const router = useRouter();
  const [tradeOpen, setTradeOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!tradeOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTradeOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [tradeOpen]);

  const onTap = (tab: Tab) => {
    if (tab.key === "trade") {
      setTradeOpen((open) => !open);
      return;
    }
    if (tab.key === "menu") {
      onOpenMenu?.();
      return;
    }
    if (tab.key === "overview") {
      if (guardNavigation("/portfolio")) return;
      router.push("/portfolio");
      return;
    }
    if (tab.section) onNavigate(tab.section);
  };

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed bottom-0 left-0 z-90 flex w-screen items-end justify-around border-t border-white/8 bg-black/95 px-1 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden"
      >
        {TABS.map((tab) => {
          const active =
            tab.key !== "overview" && tab.section !== undefined && tab.section === activeSection;
          const isTrade = tab.key === "trade";
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onTap(tab)}
              aria-current={active ? "page" : undefined}
              aria-haspopup={isTrade ? "dialog" : undefined}
              aria-expanded={isTrade ? tradeOpen : undefined}
              className={
                isTrade
                  ? "-mt-6 flex flex-1 flex-col items-center gap-1 text-white"
                  : `flex flex-1 flex-col items-center gap-1 py-2.5 ${active ? "text-white" : "text-white/50"}`
              }
            >
              {isTrade ? (
                <motion.span
                  animate={
                    tradeOpen
                      ? {
                          scale: 1.04,
                          boxShadow:
                            "0 0 0 6px rgba(254,224,103,0.10), 0 8px 30px rgba(0,0,0,0.45)",
                        }
                      : {
                          scale: 1,
                          boxShadow: "0 5px 25px rgba(0,0,0,0.35)",
                        }
                  }
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 420, damping: 28, mass: 0.7 }
                  }
                  whileHover={reduceMotion ? undefined : { scale: 1.07 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.94 }}
                  className="grid size-[64px] place-items-center overflow-hidden rounded-full bg-black"
                >
                  <tab.Icon size={64} />
                </motion.span>
              ) : (
                <tab.Icon size={23} />
              )}
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${isTrade ? "text-white" : ""}`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      <AnimatePresence>
        {tradeOpen ? (
          <motion.div
            key="trade-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
            className="fixed inset-0 z-[300] flex items-end justify-center bg-black/65 p-4 pb-[calc(82px+env(safe-area-inset-bottom))] backdrop-blur-sm md:items-center md:pb-4"
            onClick={() => setTradeOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Choose a market"
              initial={reduceMotion ? false : { opacity: 0, y: 32, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.98 }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 420, damping: 32, mass: 0.85 }
              }
              className="relative w-full max-w-md overflow-hidden rounded-[24px] border border-white/12 bg-[#171717] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
              onClick={(event) => event.stopPropagation()}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-[radial-gradient(circle_at_50%_100%,rgba(254,224,103,0.16),transparent_68%)]"
              />
              <div className="relative z-10 mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
              <div className="relative z-10 mb-4 flex items-start justify-between">
                <div>
                  <p className="text-lg font-semibold text-white">Trade</p>
                  <p className="mt-1 text-sm text-white/55">Choose a market to get started.</p>
                </div>
                <motion.button
                  type="button"
                  onClick={() => setTradeOpen(false)}
                  aria-label="Close trade menu"
                  whileHover={reduceMotion ? undefined : { rotate: 90, scale: 1.06 }}
                  whileTap={reduceMotion ? undefined : { scale: 0.9 }}
                  className="grid size-9 place-items-center rounded-full text-white/50 transition-colors hover:bg-white/8 hover:text-white"
                >
                  <X size={19} strokeWidth={1.8} />
                </motion.button>
              </div>
              <motion.div
                className="relative z-10 grid gap-2"
                initial="hidden"
                animate="show"
                variants={{
                  hidden: {},
                  show: {
                    transition: reduceMotion
                      ? undefined
                      : { delayChildren: 0.06, staggerChildren: 0.055 },
                  },
                }}
              >
                {TRADE_OPTIONS.map(({ id, label, description, Icon }) => (
                  <motion.button
                    key={id}
                    type="button"
                    variants={{
                      hidden: { opacity: 0, y: 12 },
                      show: { opacity: 1, y: 0 },
                    }}
                    whileHover={reduceMotion ? undefined : { y: -2, scale: 1.01 }}
                    whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 460, damping: 28 }
                    }
                    onClick={() => {
                      setTradeOpen(false);
                      onNavigate(id);
                    }}
                    className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-3 py-3 text-left transition-colors hover:border-[#FEE067]/60 hover:bg-[#FEE067]/10"
                  >
                    <motion.span
                      whileHover={reduceMotion ? undefined : { rotate: -5, scale: 1.08 }}
                      className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#FEE067] text-black shadow-[0_5px_18px_rgba(254,224,103,0.12)]"
                    >
                      <Icon size={20} />
                    </motion.span>
                    <span>
                      <span className="block text-sm font-semibold text-white">{label}</span>
                      <span className="block text-xs text-white/50 transition-colors group-hover:text-white/65">
                        {description}
                      </span>
                    </span>
                  </motion.button>
                ))}
              </motion.div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
