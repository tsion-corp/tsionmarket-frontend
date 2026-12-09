"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LockIcon, ShieldIcon } from "@/components/ui/icons";
import { ModalShell } from "@/components/ui/modal-shell";

export interface WalletSecurityPromptProps {
  onUnlock: () => void | Promise<void>;
}

/**
 * The entry point for a wallet provider's locked state. The provider owns the
 * actual key material; this component only explains the state and invokes its
 * unlock callback.
 */
export function WalletSecurityPrompt({ onUnlock }: WalletSecurityPromptProps) {
  const t = useTranslations("walletSecurity");
  const [open, setOpen] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const unlock = async () => {
    setUnlocking(true);
    try {
      await onUnlock();
      setOpen(false);
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="border-accent/25 bg-accent/8 hover:bg-accent/12 flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors"
        aria-haspopup="dialog"
      >
        <span className="bg-accent/15 text-accent grid size-9 shrink-0 place-items-center rounded-xl">
          <LockIcon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">{t("lockedTitle")}</span>
          <span className="mt-0.5 block text-xs text-white/55">{t("lockedCta")}</span>
        </span>
        <span aria-hidden className="text-accent text-lg">
          ›
        </span>
      </button>

      <ModalShell open={open} onClose={unlocking ? () => undefined : () => setOpen(false)} dialog>
        <div className="px-1 py-7 text-center sm:px-5 sm:py-9">
          <div className="bg-accent/15 text-accent mx-auto grid size-14 place-items-center rounded-2xl">
            <ShieldIcon size={27} />
          </div>
          <h2 className="ws-display mt-5 text-[27px] leading-tight">{t("modalTitle")}</h2>
          <p className="mx-auto mt-3 max-w-[34ch] text-sm leading-6 text-white/60">
            {t("modalBody")}
          </p>
          <button
            type="button"
            disabled={unlocking}
            onClick={() => void unlock()}
            className="bg-accent mt-7 inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 font-sans text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            {unlocking ? t("unlocking") : t("unlockButton")}
          </button>
          <button
            type="button"
            disabled={unlocking}
            onClick={() => setOpen(false)}
            className="mt-3 inline-flex min-h-10 items-center justify-center px-5 text-sm font-medium text-white/55 transition-colors hover:text-white disabled:opacity-40"
          >
            {t("closeButton")}
          </button>
        </div>
      </ModalShell>
    </>
  );
}

export function WalletTransactionSecurityNote() {
  const t = useTranslations("walletSecurity");

  return <p className="text-xs leading-5 text-white/50">{t("transactionNote")}</p>;
}
