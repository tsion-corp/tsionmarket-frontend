"use client";

import { useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Portal } from "@/components/ui/portal";
import { CheckIcon } from "@/components/ui/icons";

export interface GlobalSuccessContent {
  /** Small label above the title, e.g. "Withdrawal complete". */
  eyebrow?: string;
  title: string;
  message: string;
  /** Optional one-line receipt, e.g. "₦1,195.00 sent to your bank". */
  detail?: string;
}

// A one-slot success modal that lives above the whole app, so the flow that
// finished can close its own sheet and the confirmation still stays on screen.
// The withdrawal modal unmounts on success; if this state lived inside it the
// modal would vanish with it. The host is mounted once beside the other
// session-wide hosts in app/(session)/providers.tsx.
let current: GlobalSuccessContent | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function showGlobalSuccessModal(content: GlobalSuccessContent): void {
  current = content;
  emit();
}

export function hideGlobalSuccessModal(): void {
  if (!current) return;
  current = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useGlobalSuccess(): GlobalSuccessContent | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  );
}

export function GlobalSuccessModal() {
  const content = useGlobalSuccess();
  const reduce = useReducedMotion();
  const dismiss = () => hideGlobalSuccessModal();

  return (
    <Portal>
      <AnimatePresence>
        {content ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={dismiss}
            className="fixed inset-0 z-[500] flex items-center justify-center overflow-hidden bg-[#04050a]/82 p-4 backdrop-blur-[10px]"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(52,211,153,0.22),transparent_48%),radial-gradient(circle_at_28%_72%,rgba(129,140,248,0.18),transparent_42%),radial-gradient(circle_at_76%_66%,rgba(244,114,182,0.13),transparent_40%)]"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={content.title}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[382px] rounded-[30px] bg-[conic-gradient(from_140deg_at_50%_0%,#34d399,#22d3ee,#818cf8,#f472b6,#fbbf24,#34d399)] p-[1.5px] shadow-[0_32px_100px_-24px_rgba(0,0,0,0.95),0_0_60px_-22px_rgba(34,211,238,0.55)]"
            >
              <div className="relative overflow-hidden rounded-[28.5px] bg-[#0b1018] px-5 pt-7 pb-5 text-center">
                <div
                  aria-hidden
                  className="pointer-events-none absolute -top-24 left-1/2 h-60 w-60 -translate-x-1/2 rounded-full bg-emerald-400/22 blur-3xl"
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute top-16 -right-20 h-44 w-44 rounded-full bg-indigo-500/20 blur-3xl"
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute -bottom-12 -left-16 h-44 w-44 rounded-full bg-fuchsia-500/16 blur-3xl"
                />
                <span
                  aria-hidden
                  className="absolute top-6 left-7 text-[13px] text-amber-200/80"
                >
                  ✦
                </span>
                <span
                  aria-hidden
                  className="absolute top-11 right-8 text-[11px] text-cyan-200/75"
                >
                  ✦
                </span>
                <span
                  aria-hidden
                  className="absolute top-24 left-10 text-[9px] text-emerald-200/70"
                >
                  ●
                </span>

                <div className="relative mx-auto mb-4 inline-grid place-items-center">
                  <span
                    aria-hidden
                    className="absolute inset-[-14px] rounded-full bg-[linear-gradient(135deg,rgba(52,211,153,0.32),rgba(34,211,238,0.28),rgba(129,140,248,0.32))] blur-xl"
                  />
                  <span className="relative inline-grid h-[70px] w-[70px] place-items-center rounded-full border border-white/25 bg-[linear-gradient(135deg,#34d399_0%,#22d3ee_48%,#818cf8_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_16px_36px_-14px_rgba(34,211,238,0.85)]">
                    <CheckIcon size={34} className="text-[#041018]" />
                  </span>
                </div>

                {content.eyebrow ? (
                  <div className="relative mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-300/8 px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.12em] text-emerald-200/90 uppercase">
                    <span className="size-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)]" />
                    {content.eyebrow}
                  </div>
                ) : null}

                <h2 className="ws-display relative bg-[linear-gradient(100deg,#ffffff_0%,#a7f3d0_36%,#bae6fd_68%,#fde68a_100%)] bg-clip-text text-[27px] leading-[1.12] tracking-[-0.02em] text-transparent">
                  {content.title}
                </h2>
                <p className="relative mx-auto mt-3 max-w-[31ch] text-[14px] leading-[1.58] text-white/72">
                  {content.message}
                </p>

                {content.detail ? (
                  <div className="tnum relative mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-1.5 text-[13px] font-semibold text-white/88">
                    <span className="size-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.95)]" />
                    <span className="truncate">{content.detail}</span>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={dismiss}
                  className="relative mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-[linear-gradient(100deg,#34d399_0%,#22d3ee_48%,#818cf8_100%)] font-sans text-[15px] font-semibold text-[#04121a] shadow-[0_12px_32px_-12px_rgba(34,211,238,0.7)] transition-[filter,transform] hover:brightness-110 active:scale-[0.99]"
                >
                  Done
                </button>
                <p className="relative mt-3 text-[11.5px] text-white/35">
                  Tap outside or Done to close.
                </p>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Portal>
  );
}
