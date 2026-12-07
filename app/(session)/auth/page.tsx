"use client";

import { useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SignIn } from "@clerk/nextjs";
import { Wordmark } from "@/components/ui/wordmark";
import { returnPathFrom } from "@/lib/return-to";
import { VisualPanel } from "@/components/auth/visual-panel";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { clerkCutoverActive, readUpgradeEnv } from "@/lib/wallet-upgrade/environment";

// New-user signup with Clerk, off until the migration is verified in
// production. Existing-account holders must keep using Decane sign-in (and
// /upgrade to migrate): a freshly provisioned Clerk account can never adopt
// a Decane uid afterwards, so the two doors are labelled plainly.
// The upgrade must be on too: it is the onboarding path a new Clerk account
// lands on (provision → wallet → recovery), so signup without it would strand
// the account unmapped.
const CLERK_CUTOVER_ACTIVE = clerkCutoverActive(readUpgradeEnv());
const CLERK_SIGNUP_ENABLED =
  (CLERK_CUTOVER_ACTIVE || process.env.NEXT_PUBLIC_CLERK_SIGNUP_ENABLED === "true") &&
  process.env.NEXT_PUBLIC_WALLET_UPGRADE_ENABLED === "true";

const CREATE_CTA =
  "ws-chrome flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-4 py-4 font-sans md:rounded-[14px] md:p-3.5 text-[15px] font-semibold text-ink transition-opacity hover:opacity-90";

export default function AuthPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("auth");
  // Where they were headed before sign-in took over, when it is ours to go to.
  const returnTo = returnPathFrom(searchParams?.toString() ?? "");
  // A link they followed wins over the default landing: someone handed a game
  // at an event should reach the game.
  const onSignedIn = useCallback(
    () => router.replace(returnTo ?? "/dashboard"),
    [router, returnTo]
  );

  if (CLERK_CUTOVER_ACTIVE) {
    return (
      <div className="grid min-h-screen grid-cols-1 bg-black lg:grid-cols-[1fr_1.05fr]">
        <div className="relative flex min-h-screen flex-col p-5 sm:px-10 sm:py-8">
          <div className="self-center md:self-start">
            <Wordmark />
          </div>
          <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-12">
            <SignIn
              routing="hash"
              signUpUrl="/sign-up"
              fallbackRedirectUrl={returnTo ?? "/dashboard"}
            />
          </div>
        </div>
        <VisualPanel />
      </div>
    );
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-black lg:grid-cols-[1fr_1.05fr]">
      <div className="relative flex min-h-screen flex-col p-5 sm:px-10 sm:py-8">
        <div className="self-center md:self-start">
          <Wordmark />
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-start pt-8 pb-9 md:justify-center md:py-12">
          {CLERK_SIGNUP_ENABLED ? (
            <div className="mb-8 flex flex-col gap-3">
              <Link href="/sign-up" className={CREATE_CTA}>
                {t("newAccountCta")}
              </Link>
              <p className="text-center text-xs leading-normal text-white/45">
                {t("newAccountNote")}
              </p>
              <div className="mt-2 flex items-center gap-3.5">
                <span className="h-px flex-1 bg-white/10" />
                <span className="text-xs whitespace-nowrap text-white/40">
                  {t("existingAccountSignIn")}
                </span>
                <span className="h-px flex-1 bg-white/10" />
              </div>
            </div>
          ) : null}
          <SignInPanel variant="page" onSignedIn={onSignedIn} />
        </div>
      </div>
      <VisualPanel />
    </div>
  );
}
