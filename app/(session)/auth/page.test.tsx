import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/auth/sign-in-panel", () => ({
  SignInPanel: () => <div data-testid="sign-in-panel" />,
}));
vi.mock("@/components/auth/visual-panel", () => ({ VisualPanel: () => null }));
vi.mock("@/components/ui/wordmark", () => ({ Wordmark: () => null }));
vi.mock("@clerk/nextjs", () => ({
  SignIn: () => <div data-testid="clerk-sign-in" />,
}));

async function renderAuthPage() {
  vi.resetModules();
  const { default: AuthPage } = await import("./page");
  return render(<AuthPage />);
}

describe("/auth Clerk signup entry", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_SIGNUP_ENABLED", "");
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_ENABLED", "");
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_AUTH", "");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows only Decane sign-in by default", async () => {
    await renderAuthPage();
    expect(screen.getByTestId("sign-in-panel")).toBeTruthy();
    expect(screen.queryByText("newAccountCta")).toBeNull();
  });

  it("offers Clerk signup when the flag and the upgrade path are on", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_SIGNUP_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_ENABLED", "true");
    await renderAuthPage();
    const cta = screen.getByText("newAccountCta");
    expect(cta.closest("a")?.getAttribute("href")).toBe("/sign-up");
    // The existing-account door stays: provisioning is one-way, so returning
    // users must still reach Decane sign-in.
    expect(screen.getByTestId("sign-in-panel")).toBeTruthy();
    expect(screen.getByText("existingAccountSignIn")).toBeTruthy();
  });

  it("does not offer signup without the upgrade onboarding path", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_SIGNUP_ENABLED", "true");
    await renderAuthPage();
    expect(screen.queryByText("newAccountCta")).toBeNull();
  });

  it("uses Clerk for both auth doors after the explicit wallet cutover", async () => {
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_AUTH", "clerk");
    vi.stubEnv("NEXT_PUBLIC_WALLET_UPGRADE_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_CRYPTO_BACKEND_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_abc");

    await renderAuthPage();

    expect(screen.getByTestId("clerk-sign-in")).toBeTruthy();
    expect(screen.queryByTestId("sign-in-panel")).toBeNull();
  });
});
