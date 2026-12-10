"use client";

import { useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { closeSignIn } from "@/hooks/use-sign-in";

// A signed-in Clerk user needs a platform uid before opening an app session.
export function ClerkSetupGate({ children }: { children: React.ReactNode }) {
  const { isSignedIn, sessionClaims } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const needsSetup = isSignedIn && !sessionClaims?.uid && pathname !== "/upgrade";
  useEffect(() => {
    if (needsSetup) {
      closeSignIn();
      router.replace("/upgrade");
    }
  }, [needsSetup, router]);
  if (needsSetup) {
    return (
      <p role="status" className="p-6 text-white/70">
        Checking your account…
      </p>
    );
  }
  return children;
}
