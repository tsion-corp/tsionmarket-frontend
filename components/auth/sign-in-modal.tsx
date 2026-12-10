"use client";

import { useCallback } from "react";
import { SignIn } from "@clerk/nextjs";
import { ModalShell } from "@/components/ui/modal-shell";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { closeSignIn } from "@/hooks/use-sign-in";
import { useSignInMode } from "@/hooks/use-sign-in";
import {
  clerkCutoverActive,
  readUpgradeEnv,
  walletUpgradeConfig,
} from "@/lib/wallet-upgrade/environment";
import { usePathname, useSearchParams } from "next/navigation";

export function SignInModal() {
  const onSignedIn = useCallback(() => closeSignIn(), []);
  const mode = useSignInMode();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const returnTo = `${pathname ?? "/dashboard"}${searchParams?.toString() ? `?${searchParams}` : ""}`;
  const useClerk = mode === "default" && clerkCutoverActive(readUpgradeEnv());
  const upgradeEnabled = walletUpgradeConfig(readUpgradeEnv()).enabled;
  const clerkLanding = upgradeEnabled ? "/upgrade" : returnTo;

  return (
    <ModalShell open onClose={closeSignIn}>
      {useClerk ? (
        <SignIn routing="hash" signUpUrl="/sign-up" fallbackRedirectUrl={clerkLanding} />
      ) : (
        <SignInPanel variant="modal" onSignedIn={onSignedIn} />
      )}
    </ModalShell>
  );
}
