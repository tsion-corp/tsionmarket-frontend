"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";
import { useTranslations } from "next-intl";
import { useIdleLogout } from "@/hooks/use-idle-logout";
import { MarketLogo } from "@/components/ui/market-logo";
import { toast } from "@/lib/toast";
import { SignInRequiredModal } from "@/components/auth/sign-in-required-modal";

// Sign the user out after this long with no interaction, so a funded session
// left open on an unattended device doesn't stay open. Twelve hours: two
// signed people out in the middle of ordinary use.
const IDLE_TIMEOUT_HOURS = 12;
const IDLE_TIMEOUT_MS = IDLE_TIMEOUT_HOURS * 60 * 60 * 1000;

interface AuthGuardProps {
  children: React.ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const { ready, authenticated } = usePrivy();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("auth");
  const showPortfolioSignIn = ready && !authenticated && pathname === "/portfolio";

  useEffect(() => {
    if (ready && !authenticated && !showPortfolioSignIn) {
      router.replace("/auth");
    }
  }, [ready, authenticated, router, showPortfolioSignIn]);

  // The message derives its figure from the same constant as the timer. The
  // two had drifted: the timer said two hours while the toast said fifteen
  // minutes, in English regardless of locale.
  useIdleLogout(IDLE_TIMEOUT_MS, ready && authenticated, () =>
    toast.info(t("idleSignedOut", { hours: IDLE_TIMEOUT_HOURS }))
  );

  // Privy is the browser authority. Even when the server found a session
  // cookie, do not paint a protected route until the browser confirms it.
  // Otherwise a signed-out browser can briefly see Spot and other product UI.
  const holdBack = !ready || (!authenticated && !showPortfolioSignIn);
  if (holdBack) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-black">
        {/* The loop is the loading affordance: white paint, glitch, settle. */}
        <MarketLogo className="w-[170px]" />
        <span className="text-sm text-white/50">Loading…</span>
      </div>
    );
  }

  return (
    <>
      {children}
      {showPortfolioSignIn ? <SignInRequiredModal /> : null}
    </>
  );
}
