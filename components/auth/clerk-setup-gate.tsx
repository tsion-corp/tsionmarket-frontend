"use client";

import { useEffect, useState } from "react";
import { useAuth, useClerk } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { getPlatformToken } from "@/lib/clerk-template";
import { decodeClerkUserId } from "@/lib/clerk-user-id";
import { registerClerkTokenSource } from "@/lib/auth-token";
import { setClerkSession } from "@/lib/clerk-session";

type SetupCheck = "idle" | "checking" | "mapped" | "unmapped";

export function ClerkSetupGate({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, sessionClaims, getToken } = useAuth();
  const { signOut } = useClerk();
  const pathname = usePathname();
  const router = useRouter();
  const [check, setCheck] = useState<SetupCheck>("idle");

  const needsSetup = isSignedIn && !sessionClaims?.uid && pathname !== "/upgrade";

  useEffect(() => {
    if (!isLoaded || !needsSetup || check !== "idle") return;

    let cancelled = false;
    void (async () => {
      try {
        // Linking updates Clerk's external_id. Force a fresh session token
        // before deciding this returning user still needs setup.
        const token = await getPlatformToken(getToken, { skipCache: true });
        if (cancelled) return;

        const uid = token ? decodeClerkUserId(token) : null;
        if (uid && token) {
          registerClerkTokenSource(() => token);
          setClerkSession({ loaded: true, uid, signOut });
          setCheck("mapped");
          return;
        }

        setCheck("unmapped");
        router.replace("/upgrade");
      } catch {
        if (cancelled) return;
        setCheck("unmapped");
        router.replace("/upgrade");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [check, getToken, isLoaded, needsSetup, router, signOut]);

  const checking = !isLoaded || (needsSetup && (check === "idle" || check === "checking"));
  if (!checking) return children;

  return (
    <>
      {children}
      <div className="fixed inset-0 z-[500] grid place-items-center bg-black/65 p-4 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clerk-setup-check-title"
          className="ws-card flex w-full max-w-sm flex-col items-center gap-4 p-7 text-center"
        >
          <span
            aria-hidden
            className="size-8 animate-spin rounded-full border-2 border-white/20 border-t-white"
          />
          <p id="clerk-setup-check-title" className="text-sm text-white/75">
            Checking your account…
          </p>
        </div>
      </div>
    </>
  );
}
