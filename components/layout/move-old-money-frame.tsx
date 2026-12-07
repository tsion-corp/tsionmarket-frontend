"use client";

import { createPortal } from "react-dom";
import { CloseIcon } from "@/components/ui/icons";

/** Shared Market 2.0-style migration modal chrome. */
export function MoveOldMoneyFrame({
  onClose,
  children,
  dismissible = true,
}: {
  onClose: () => void;
  children: React.ReactNode;
  dismissible?: boolean;
}) {
  return createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[440]">
      <div aria-hidden="true" className="absolute inset-0 bg-black/70 backdrop-blur-[7px]" />
      <div className="pointer-events-none absolute inset-0 flex items-end justify-center md:items-center md:p-6">
        <div className="ws-beam-upgrade pointer-events-auto relative w-full rounded-t-[24px] md:w-[min(520px,100%)] md:rounded-[24px]">
          <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-[24px] border border-white/14 bg-black shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_-20px_90px_-30px_rgba(0,0,0,0.9)] md:rounded-[24px]">
            {dismissible ? (
              <button
                onClick={onClose}
                aria-label="Close"
                className="absolute top-[18px] right-[18px] z-[1] grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-full border border-white/12 bg-white/6 text-white/70"
              >
                <CloseIcon />
              </button>
            ) : null}
            <div className="relative">{children}</div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
