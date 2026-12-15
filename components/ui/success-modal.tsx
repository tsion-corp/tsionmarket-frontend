"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Portal } from "@/components/ui/portal";
import { SuccessPanel } from "@/components/ui/success-panel";

/**
 * A centered confirmation dialog for money arriving or leaving: deposits and
 * withdrawals. Sits above the funding sheet (z-[400]) so it is the one thing
 * the user sees when the async settlement completes.
 */
export function SuccessModal({
  open,
  title,
  children,
  onDone,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  return (
    <Portal>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onDone}
            className="fixed inset-0 z-[400] flex items-center justify-center bg-black/62 p-4 backdrop-blur-[7px]"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
              animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="bg-sheet w-full max-w-[380px] rounded-[24px] border border-white/14 px-5 pt-5 pb-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_24px_80px_-24px_rgba(0,0,0,0.9)]"
            >
              <SuccessPanel title={title} onDone={onDone}>
                {children}
              </SuccessPanel>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Portal>
  );
}
