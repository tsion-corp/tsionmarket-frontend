import { ClerkSetupGate } from "./clerk-setup-gate";
import { ClerkProvider } from "@clerk/nextjs";
import { ClerkTokenBridge } from "@/components/providers/clerk-token-bridge";

/**
 * Clerk, mounted only on the routes that use it (sign-in, sign-up, the wallet
 * upgrade, and the signed-in shell once a Clerk session can drive the app).
 * It used to wrap the whole app from the root layout, which shipped Clerk's
 * client code to every page, the landing page and the privacy policy
 * included. The app keeps heavy providers out of the routes that don't need
 * them (see app/(session)/layout.tsx); this does the same.
 *
 * Without keys it renders nothing extra, so a deployment that has no Clerk
 * behaves exactly as before.
 */
export function ClerkScope({
  children,
  requireSetup = false,
}: {
  children: React.ReactNode;
  requireSetup?: boolean;
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return <>{children}</>;
  return (
    <ClerkProvider>
      <ClerkTokenBridge />
      {requireSetup ? <ClerkSetupGate>{children}</ClerkSetupGate> : children}
    </ClerkProvider>
  );
}
