"use client";

import { useCallback, useEffect } from "react";
import { SignIn, useAuth } from "@clerk/nextjs";
import { ModalShell } from "@/components/ui/modal-shell";
import { SignInPanel } from "@/components/auth/sign-in-panel";
import { closeSignIn } from "@/hooks/use-sign-in";
import { useSignInMode } from "@/hooks/use-sign-in";
import { clerkCutoverActive, readUpgradeEnv } from "@/lib/wallet-upgrade/environment";
import { usePathname, useSearchParams } from "next/navigation";

export function SignInModal() {
  const onSignedIn = useCallback(() => closeSignIn(), []);
  const mode = useSignInMode();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const returnTo = `${pathname ?? "/dashboard"}${searchParams?.toString() ? `?${searchParams}` : ""}`;
  const useClerk = mode === "default" && clerkCutoverActive(readUpgradeEnv());

  return (
    <ModalShell open onClose={closeSignIn}>
      {useClerk ? (
        <ClerkModalContent returnTo={returnTo} />
      ) : (
        <SignInPanel variant="modal" onSignedIn={onSignedIn} />
      )}
    </ModalShell>
  );
}

function ClerkModalContent({ returnTo }: { returnTo: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => {
    if (isSignedIn) closeSignIn();
  }, [isSignedIn]);
  const loading = (
    <p role="status" className="p-6 text-white/70">
      Loading sign-in…
    </p>
  );
  if (!isLoaded || isSignedIn) return loading;
  return (
    <SignIn routing="hash" signUpUrl="/sign-up" fallbackRedirectUrl={returnTo} fallback={loading} />
  );
}
