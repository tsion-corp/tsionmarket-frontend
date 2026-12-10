import { SignIn } from "@clerk/nextjs";
import { notFound } from "next/navigation";
import {
  clerkCutoverActive,
  readUpgradeEnv,
  walletUpgradeConfig,
} from "@/lib/wallet-upgrade/environment";
import { Suspense } from "react";

export default function SignInPage() {
  // These pages exist only where Clerk is configured.
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) notFound();
  const env = readUpgradeEnv();
  const landing = clerkCutoverActive(env)
    ? "/portfolio"
    : walletUpgradeConfig(env).enabled
      ? "/upgrade"
      : "/";
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Suspense>
        <SignIn fallbackRedirectUrl={landing} />
      </Suspense>
    </div>
  );
}
