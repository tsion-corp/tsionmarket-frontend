"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ModalShell } from "@/components/ui/modal-shell";

export function SignInRequiredModal() {
  const t = useTranslations("auth");

  return (
    <ModalShell
      open
      onClose={() => undefined}
      panelClassName="border-white/12 bg-[#111113]"
      closeButtonClassName="hidden"
    >
      <div className="px-2 py-7 text-center sm:px-5 sm:py-9">
        <div className="bg-accent/15 text-accent mx-auto grid size-12 place-items-center rounded-2xl">
          <span className="text-xl" aria-hidden>
            ◇
          </span>
        </div>
        <h1 className="ws-display mt-5 text-[28px] leading-tight">{t("portfolioSignInTitle")}</h1>
        <p className="mx-auto mt-3 max-w-[34ch] text-sm leading-6 text-white/60">
          {t("portfolioSignInBody")}
        </p>
        <Link
          href="/auth"
          className="mt-7 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-white px-5 font-sans text-sm font-semibold text-black transition-opacity hover:opacity-90"
        >
          {t("portfolioSignInCta")}
        </Link>
      </div>
    </ModalShell>
  );
}
