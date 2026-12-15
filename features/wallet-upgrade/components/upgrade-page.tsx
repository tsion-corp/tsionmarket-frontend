"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserButton, useAuth, useClerk, useUser } from "@clerk/nextjs";
import { useSocialAuth } from "decane-connect-kit";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AccountAvatar } from "@/components/ui/account-avatar";
import { ArkMark } from "@/components/ui/ark-mark";
import { AppChromeProvider, useAppChrome } from "@/components/layout/app-chrome";
import { Sidebar } from "@/components/layout/sidebar";
import { TabBar } from "@/components/layout/tab-bar";
import { BRAND } from "@/lib/brand";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronLeftIcon,
  LockIcon,
  ShieldIcon,
  WalletIcon,
} from "@/components/ui/icons";
import { useAuthSession } from "@/hooks/use-auth-session";
import { registerClerkTokenSource } from "@/lib/auth-token";
import { getPlatformToken } from "@/lib/clerk-template";
import { waitForMappedSessionToken } from "@/lib/clerk-session-refresh";
import { setClerkSession } from "@/lib/clerk-session";
import { useAppNavigate } from "@/hooks/use-app-navigate";
import { openSignInAs } from "@/hooks/use-sign-in";
import type { WalletUpgradeConfig } from "@/lib/wallet-upgrade/environment";
import { useDecaneAccount } from "../hooks/use-decane-account";
import { useMoveScan } from "../hooks/use-move-funds";
import { markWalletUpgradeDone } from "@/lib/wallet-upgrade/visibility";
import { UPGRADE_STATUS_KEY, getUpgradeStatus, linkAccounts, provisionAccount } from "../lib/api";
import { linkErrorMessage } from "../lib/link-errors";
import { destinationsFromWallet, nothingToMove, sourcesMatchLink } from "../lib/move-funds";
import { EMPTY_PROGRESS, deriveSteps, nextStep, type Step } from "../lib/steps";
import { addressesOf } from "../lib/wallet-flow";
import { MoveFundsPanel } from "./move-funds-panel";
import { KICKER, LINK, NOTICE, PANEL, PRIMARY, SECONDARY, SMALL, TITLE, BODY } from "./ui";
import { UpgradeStepper, shortLabel } from "./upgrade-stepper";
import { WalletPanel, useWalletState } from "./wallet-panel";

/**
 * The wallet upgrade, start to finish, on one page.
 *
 * One thing to do at a time: the rail shows where you are, the card beside it
 * shows only the current step. Clerk lands people here after they sign in, so
 * this is also where the profile button lives. Decane stays mounted on purpose:
 * it is how a person proves the old wallet is theirs and how the move is signed.
 *
 * Only the steps that really work are active; the others say what they wait on.
 */

export function UpgradePage({ config }: { config: WalletUpgradeConfig }) {
  return (
    <AppChromeProvider>
      <UpgradeChrome config={config} />
    </AppChromeProvider>
  );
}

function UpgradeChrome({ config }: { config: WalletUpgradeConfig }) {
  const { nav, activeSection } = useAppChrome();
  const navigate = useAppNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const router = useRouter();
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/portfolio");
  };

  return (
    <div className="min-h-screen bg-black">
      <Sidebar
        hideSignIn={config.auth === "clerk"}
        items={nav}
        activeSection={activeSection}
        onNavigate={navigate}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
      />
      <main className="relative min-h-dvh bg-black text-white md:ml-[248px]">
        {/* A soft light from above, so the page has depth without a picture. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(70%_100%_at_50%_0%,rgba(212,212,216,0.14),transparent_72%)]"
        />
        <div className="@container/upgrade relative mx-auto w-full max-w-[1200px] px-4 pt-4 pb-[calc(88px+env(safe-area-inset-bottom))] sm:px-6 md:pb-12 xl:px-10 xl:pt-9">
          {config.blockedReason ? (
            <Blocked config={config} onBack={goBack} />
          ) : config.auth === "clerk" ? (
            <Flow config={config} onBack={goBack} />
          ) : (
            <DecaneFlow config={config} onBack={goBack} />
          )}
        </div>
      </main>
      <TabBar
        activeSection={activeSection}
        onNavigate={navigate}
        onOpenMenu={() => setMenuOpen(true)}
      />
    </div>
  );
}

function EnvironmentPill({ config }: { config: WalletUpgradeConfig }) {
  const rehearsal = config.target === "development" || config.dryRun;
  // Long on a wide screen, a word on a phone, where the logo needs the room.
  const [long, short] =
    config.target === "development"
      ? ["Development · nothing real moves", "Rehearsal"]
      : config.dryRun
        ? ["Production · dry run", "Dry run"]
        : ["Production", "Live"];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] font-medium whitespace-nowrap ${
        rehearsal
          ? "border-amber-300/25 bg-amber-300/10 text-amber-100"
          : "border-white/12 bg-white/5 text-white/70"
      }`}
    >
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${rehearsal ? "bg-amber-300" : "bg-emerald-300"}`}
      />
      <span className="@min-[44rem]/upgrade:hidden">{short}</span>
      <span className="hidden @min-[44rem]/upgrade:inline">{long}</span>
    </span>
  );
}

function TopBar({
  config,
  right,
  onBack,
}: {
  config: WalletUpgradeConfig;
  right?: React.ReactNode;
  onBack: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex items-center gap-2 @min-[44rem]/upgrade:gap-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-white/12 bg-white/6 text-white/75 transition-colors hover:bg-white/12 hover:text-white"
        >
          <ChevronLeftIcon size={18} />
        </button>
        <ArkMark height={20} />
        <span className="hidden h-4 w-px bg-white/15 @min-[44rem]/upgrade:block" />
        <span className="hidden text-[13px] text-white/45 @min-[44rem]/upgrade:block">
          Wallet upgrade
        </span>
      </div>
      <div className="flex items-center gap-3">
        <EnvironmentPill config={config} />
        {right}
      </div>
    </header>
  );
}

function Blocked({ config, onBack }: { config: WalletUpgradeConfig; onBack: () => void }) {
  return (
    <>
      <TopBar config={config} onBack={onBack} />
      <div className="mx-auto mt-24 max-w-md text-center">
        <h1 className={TITLE}>The wallet upgrade is switched off</h1>
        <p role="alert" className={`${NOTICE.error} mt-6 text-left`}>
          {config.blockedReason}
        </p>
      </div>
    </>
  );
}

const TRUST = [
  {
    icon: LockIcon,
    title: "Locked on your device",
    text: "Your keys are made here and sealed with a passphrase only you know.",
  },
  {
    icon: ShieldIcon,
    title: "We can't touch your funds",
    text: "We never see your keys, so we have nothing that could move your money.",
  },
  {
    icon: WalletIcon,
    title: "Nothing changes until you say",
    text: "Your current wallet stays exactly as it is until you press move.",
  },
] as const;

function Trust() {
  return (
    <ul className="grid gap-3 @min-[34rem]/panel:grid-cols-3">
      {TRUST.map(({ icon: Icon, title, text }) => (
        <li
          key={title}
          className="flex flex-col gap-2.5 rounded-2xl border border-white/8 bg-white/[0.025] p-4"
        >
          <span className="grid size-8 place-items-center rounded-full bg-white/8 text-white/80">
            <Icon size={15} />
          </span>
          <div className="text-[14px] font-medium text-white">{title}</div>
          <p className="text-[12.5px] leading-snug text-white/50">{text}</p>
        </li>
      ))}
    </ul>
  );
}

function Flow({ config, onBack }: { config: WalletUpgradeConfig; onBack: () => void }) {
  const clerk = useAuth();
  const { user } = useUser();
  const decaneAccount = useDecaneAccount();
  const queryClient = useQueryClient();

  const status = useQuery({
    queryKey: [...UPGRADE_STATUS_KEY, clerk.userId],
    queryFn: () => getUpgradeStatus(() => getPlatformToken(clerk.getToken)),
    enabled: config.linkAvailable && Boolean(clerk.isSignedIn),
    staleTime: 30_000,
    retry: false,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: UPGRADE_STATUS_KEY });
  const link = useMutation({
    mutationFn: () => linkAccounts(() => getPlatformToken(clerk.getToken)),
    onSuccess: refresh,
  });
  const provision = useMutation({
    mutationFn: () => provisionAccount(() => getPlatformToken(clerk.getToken)),
    onSuccess: refresh,
  });

  const uid = status.data?.uid ?? null;
  const wallet = useWalletState(uid, config.walletAvailable && Boolean(status.data?.linked));
  const hasWallet = wallet.data ? wallet.data.kind !== "none" : false;
  const newWallet = wallet.data && wallet.data.kind !== "none" ? wallet.data.wallet : null;
  const destinations = newWallet ? destinationsFromWallet(addressesOf(newWallet)) : null;

  // The funds step is done once nothing is left to move, never from a rehearsal.
  const linkedAddresses = status.data?.legacy ?? null;
  const sources = { evm: decaneAccount.evmAddress, solana: decaneAccount.solanaAddress };
  const moveScan = useMoveScan(
    sources,
    config.moveFundsAvailable &&
      hasWallet &&
      decaneAccount.authenticated &&
      sourcesMatchLink(sources, linkedAddresses)
  );
  const fundsMoved =
    !config.dryRun && moveScan.data !== undefined && nothingToMove(moveScan.data.plan);
  useEffect(() => {
    if (fundsMoved && uid) markWalletUpgradeDone(uid);
  }, [fundsMoved, uid]);

  const progress = {
    ...EMPTY_PROGRESS,
    walletCreated: hasWallet,
    // A wallet record alone does not prove this browser can open it. Keep the
    // upgrade here until the wallet is unlocked and this device is registered.
    recoveryConfirmed: wallet.data?.kind === "unlocked" && wallet.data.deviceEnrolled,
    fundsMoved,
    clerkSignedIn: Boolean(clerk.isSignedIn),
    decaneSignedIn: decaneAccount.authenticated,
    linked: status.data?.linked ?? false,
    noLegacyAccount: status.data?.method === "new_user",
  };
  const steps = deriveSteps(config, progress);
  const next = nextStep(steps);
  const email = user?.primaryEmailAddress?.emailAddress;

  // Until Clerk and the link status have answered, the steps would flash "sign
  // in" for someone who is already signed in. Show a placeholder instead.
  const loading =
    !clerk.isLoaded ||
    (config.linkAvailable && Boolean(clerk.isSignedIn) && status.isPending) ||
    (Boolean(status.data?.linked) && config.walletAvailable && wallet.isPending);

  const statusUnavailable = clerk.isSignedIn && (status.isError || !config.linkAvailable);
  const showStartFresh =
    config.linkAvailable &&
    clerk.isSignedIn &&
    !decaneAccount.authenticated &&
    status.isSuccess &&
    !status.data.linked;

  // Do not make people understand that there are two providers. Once the new
  // sign-in is complete, ask one plain-language question before showing the
  // technical linking steps.
  const needsAccountPath = showStartFresh && status.data.method === null;

  const stepNumber = next ? steps.findIndex((s) => s.id === next.id) + 1 : steps.length;
  // The wallet card stays on screen once it exists, as a quiet summary beside
  // whatever the current step is.
  const walletIsFocus = next?.id === "wallet" || next?.id === "recovery";
  const showWalletBelow = hasWallet && !walletIsFocus && Boolean(uid);

  return (
    <Layout
      config={config}
      steps={steps}
      next={next}
      showProgress={!loading && !statusUnavailable}
      onBack={onBack}
      right={
        <div className="flex items-center gap-2.5" data-testid="clerk-profile">
          {clerk.isLoaded && clerk.isSignedIn ? (
            <>
              {email ? (
                <span className="hidden max-w-[11rem] truncate text-[12.5px] text-white/50 @min-[52rem]/upgrade:block">
                  {email}
                </span>
              ) : null}
              <UserButton />
            </>
          ) : null}
        </div>
      }
    >
      {loading ? (
        <Skeleton />
      ) : statusUnavailable ? (
        <article className={PANEL}>
          <h2 className={TITLE}>You’re signed in</h2>
          <p role="alert" className={BODY}>
            Account setup is currently unavailable. Please try again.
          </p>
          {config.linkAvailable && (
            <button
              type="button"
              disabled={status.isFetching}
              className={PRIMARY}
              onClick={() => void status.refetch()}
            >
              {status.isFetching ? "Checking…" : "Retry account check"}
            </button>
          )}
        </article>
      ) : (
        <>
          {needsAccountPath ? (
            <AccountPathChoice
              pending={provision.isPending}
              error={provision.error}
              onMigrate={() => openSignInAs("decane")}
              onStartFresh={() => provision.mutate()}
            />
          ) : (
            <>
              <Focus
                config={config}
                step={next}
                stepNumber={stepNumber}
                total={steps.length}
                uid={uid}
                link={{ pending: link.isPending, error: link.error, run: () => link.mutate() }}
                moveFunds={
                  config.moveFundsAvailable &&
                  hasWallet &&
                  destinations &&
                  decaneAccount.authenticated ? (
                    <MoveFundsPanel
                      config={config}
                      linked={linkedAddresses}
                      destinations={destinations}
                      accountId={uid}
                    />
                  ) : null
                }
              />
              {next && ["clerk", "decane", "link"].includes(next.id) ? <Trust /> : null}
              {showStartFresh ? (
                <StartFresh
                  pending={provision.isPending}
                  error={provision.error}
                  run={() => provision.mutate()}
                />
              ) : null}
            </>
          )}
          {showWalletBelow && uid ? <WalletPanel uid={uid} /> : null}
        </>
      )}
    </Layout>
  );
}

/**
 * The upgrade with Decane as the one sign-in (the default). There is a single
 * account: the Decane session already carries the platform id, so the wallet
 * service reads it directly and nothing needs linking.
 */
function DecaneFlow({ config, onBack }: { config: WalletUpgradeConfig; onBack: () => void }) {
  const session = useAuthSession();
  const account = useDecaneAccount();
  const uid = session.userId;

  const wallet = useWalletState(uid, config.walletAvailable && session.authenticated);
  const hasWallet = wallet.data ? wallet.data.kind !== "none" : false;
  const newWallet = wallet.data && wallet.data.kind !== "none" ? wallet.data.wallet : null;
  const destinations = newWallet ? destinationsFromWallet(addressesOf(newWallet)) : null;

  // What is read and what is spent are the same Decane session, so there is no
  // second account to compare it against.
  const sources = { evm: account.evmAddress, solana: account.solanaAddress };
  const moveScan = useMoveScan(
    sources,
    config.moveFundsAvailable && hasWallet && session.authenticated
  );
  const fundsMoved =
    !config.dryRun && moveScan.data !== undefined && nothingToMove(moveScan.data.plan);
  useEffect(() => {
    if (fundsMoved && uid) markWalletUpgradeDone(uid);
  }, [fundsMoved, uid]);

  const steps = deriveSteps(config, {
    ...EMPTY_PROGRESS,
    decaneSignedIn: session.authenticated,
    walletCreated: hasWallet,
    // A wallet record alone does not prove this browser can open it. Keep the
    // upgrade here until the wallet is unlocked and this device is registered.
    recoveryConfirmed: wallet.data?.kind === "unlocked" && wallet.data.deviceEnrolled,
    fundsMoved,
  });
  const next = nextStep(steps);
  const stepNumber = next ? steps.findIndex((s) => s.id === next.id) + 1 : steps.length;

  const loading =
    !session.ready || (session.authenticated && config.walletAvailable && wallet.isPending);
  const walletIsFocus = next?.id === "wallet" || next?.id === "recovery";
  const showWalletBelow = hasWallet && !walletIsFocus && Boolean(uid);

  return (
    <Layout
      config={config}
      steps={steps}
      next={next}
      onBack={onBack}
      right={session.authenticated ? <AccountChip session={session} /> : null}
    >
      {loading ? (
        <Skeleton />
      ) : (
        <>
          <Focus
            config={config}
            step={next}
            stepNumber={stepNumber}
            total={steps.length}
            uid={uid}
            link={{ pending: false, error: null, run: () => undefined }}
            moveFunds={
              config.moveFundsAvailable && hasWallet && destinations && session.authenticated ? (
                <MoveFundsPanel
                  config={config}
                  linked={sources}
                  destinations={destinations}
                  accountId={uid}
                />
              ) : null
            }
          />
          {next?.id === "decane" ? <Trust /> : null}
          {showWalletBelow && uid ? <WalletPanel uid={uid} /> : null}
        </>
      )}
    </Layout>
  );
}

function AccountChip({ session }: { session: ReturnType<typeof useAuthSession> }) {
  const label = session.profile.name || session.profile.email;
  return (
    <div className="flex items-center gap-2.5" data-testid="account-chip">
      <AccountAvatar
        seed={session.userId ?? session.evmAddress ?? "account"}
        name={label}
        size={28}
      />
      {label ? (
        <span className="hidden max-w-[11rem] truncate text-[12.5px] text-white/60 @min-[52rem]/upgrade:block">
          {label}
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => void session.logout()}
        className="text-[12.5px] text-white/45 underline underline-offset-4 transition-colors hover:text-white"
      >
        Sign out
      </button>
    </div>
  );
}

/** The frame both flows share: the rail on the left, the current step on the right. */
function Layout({
  config,
  steps,
  next,
  onBack,
  right,
  showProgress = true,
  children,
}: {
  config: WalletUpgradeConfig;
  steps: ReadonlyArray<Step>;
  next: Step | null;
  onBack: () => void;
  right?: React.ReactNode;
  showProgress?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <TopBar config={config} onBack={onBack} right={right} />

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5 @min-[44rem]/upgrade:mt-9 @min-[52rem]/upgrade:grid-cols-[minmax(13rem,0.8fr)_minmax(0,2fr)] @min-[52rem]/upgrade:gap-[clamp(2rem,4vw,4rem)]">
        <aside className="flex min-w-0 flex-col gap-5 @min-[52rem]/upgrade:sticky @min-[52rem]/upgrade:top-8 @min-[52rem]/upgrade:gap-8 @min-[52rem]/upgrade:self-start">
          <div className="flex flex-col gap-4">
            <div className={KICKER}>Wallet upgrade</div>
            <h1 className="ws-display text-[clamp(1.75rem,4cqi,2.625rem)] leading-[1.06] tracking-[-0.03em] text-balance">
              A wallet only <span className="text-white/55">you</span> can open.
            </h1>
            <p className={BODY}>
              Move to a wallet whose keys are made and locked on your device. It takes a few
              minutes, and you stay in control the whole way.
            </p>
          </div>

          {showProgress && (
            <UpgradeStepper steps={steps} currentId={next?.id ?? null} auth={config.auth} />
          )}
        </aside>

        <section className="@container/panel flex min-w-0 flex-col gap-5" aria-live="polite">
          {children}
        </section>
      </div>
    </>
  );
}

function Skeleton() {
  return (
    <div className={`${PANEL} animate-pulse`} aria-busy aria-label="Loading">
      <div className="h-3 w-24 rounded-full bg-white/10" />
      <div className="h-8 w-2/3 rounded-xl bg-white/10" />
      <div className="h-4 w-full rounded-full bg-white/8" />
      <div className="h-4 w-4/5 rounded-full bg-white/8" />
      <div className="mt-4 h-12 w-full rounded-full bg-white/10" />
    </div>
  );
}

interface LinkAction {
  pending: boolean;
  error: unknown;
  run: () => void;
}

function Focus({
  config,
  step,
  stepNumber,
  total,
  uid,
  link,
  moveFunds,
}: {
  config: WalletUpgradeConfig;
  step: Step | null;
  stepNumber: number;
  total: number;
  uid: string | null;
  link: LinkAction;
  moveFunds: React.ReactNode;
}) {
  if (!step) return <Complete config={config} />;

  // The wallet and the funds have their own panels, which carry their own
  // headings; the step only adds a small line of context above them.
  if (step.state === "ready" && (step.id === "wallet" || step.id === "recovery") && uid) {
    return (
      <>
        <Context stepNumber={stepNumber} total={total} step={step} />
        <WalletPanel uid={uid} />
      </>
    );
  }
  if (step.state === "ready" && step.id === "funds" && moveFunds) {
    return (
      <>
        <Context stepNumber={stepNumber} total={total} step={step} />
        {moveFunds}
      </>
    );
  }

  return (
    <article className={PANEL}>
      <div className="flex flex-col gap-3">
        <div className={KICKER}>
          Step {stepNumber} of {total}
        </div>
        <h2 className={TITLE}>{step.title}</h2>
        <p className={BODY}>{step.description}</p>
      </div>
      <Action step={step} link={link} />
    </article>
  );
}

function Context({ stepNumber, total, step }: { stepNumber: number; total: number; step: Step }) {
  return (
    <div className="flex items-center gap-3 px-1">
      <span className={KICKER}>
        Step {stepNumber} of {total}
      </span>
      <span className="h-px flex-1 bg-white/10" />
      <span className="text-[12.5px] text-white/45">{shortLabel(step.id)}</span>
    </div>
  );
}

function Action({ step, link }: { step: Step; link: LinkAction }) {
  if (step.state !== "ready") {
    return (
      <div
        className={`${SMALL} rounded-2xl border border-dashed border-white/12 px-4 py-3.5 text-[13.5px]`}
      >
        {step.reason ?? "Not available yet."}
      </div>
    );
  }
  if (step.id === "clerk") {
    return (
      <Link href="/sign-in" className={PRIMARY}>
        Sign in to your new account <ArrowRightIcon size={15} />
      </Link>
    );
  }
  if (step.id === "decane") {
    return (
      <button type="button" onClick={() => openSignInAs("decane")} className={PRIMARY}>
        {step.title} <ArrowRightIcon size={15} />
      </button>
    );
  }
  if (step.id === "link") {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" disabled={link.pending} onClick={link.run} className={PRIMARY}>
          {link.pending ? "Connecting…" : "Connect your accounts"}
        </button>
        {link.error ? (
          <p role="alert" className={NOTICE.error}>
            {linkErrorMessage(link.error)}
          </p>
        ) : null}
      </div>
    );
  }
  return null;
}

function Complete({ config }: { config: WalletUpgradeConfig }) {
  // Linking writes the account id after the current session token was issued.
  // Do not disconnect the old session or leave this page until a REFRESHED new
  // token carries that id; otherwise /portfolio immediately sends the person
  // back here and the wallet service rejects the stale token.
  const { disconnect } = useSocialAuth();
  const { getToken: getClerkToken } = useAuth();
  const { signOut } = useClerk();
  const [retry, setRetry] = useState(0);
  const [phase, setPhase] = useState<"preparing" | "failed">("preparing");
  const handoff = config.auth === "clerk" && !config.dryRun;
  useEffect(() => {
    if (!handoff) return;
    let cancelled = false;
    void (async () => {
      const mapped = await waitForMappedSessionToken((options) =>
        getPlatformToken(getClerkToken, options)
      );
      if (cancelled) return;
      if (!mapped) {
        setPhase("failed");
        return;
      }

      // Publish the mapped session before dropping the old one, so the auth
      // seam and every API request already agree on the new identity.
      registerClerkTokenSource(() => mapped.token);
      setClerkSession({ loaded: true, uid: mapped.uid, signOut });
      // Never let the old sign-in hold the handoff hostage: the reload drops
      // its session regardless, and the mapped session above is what counts.
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          disconnect(),
          new Promise((_resolve, reject) => {
            timeout = setTimeout(() => reject(new Error("sign-out timed out")), 3_000);
          }),
        ]);
      } catch {
        // Continue anyway; the reload drops the old session.
      } finally {
        if (timeout) clearTimeout(timeout);
      }
      if (!cancelled) window.location.assign("/portfolio");
    })();
    return () => {
      cancelled = true;
    };
  }, [handoff, disconnect, getClerkToken, retry, signOut]);

  const goToPortfolio = () => {
    if (!handoff) {
      window.location.assign("/portfolio");
      return;
    }
    setPhase("preparing");
    setRetry((value) => value + 1);
  };

  return (
    <article className={`${PANEL} items-center text-center`}>
      <span className="bg-upgrade text-ink grid size-14 place-items-center rounded-full">
        <CheckIcon size={26} />
      </span>
      <h2 className={TITLE}>Your upgrade is complete</h2>
      <p className={`${BODY} max-w-sm`}>
        {config.dryRun
          ? "That was a rehearsal: nothing was sent."
          : "Your wallet is yours alone now, and your funds are in it."}
      </p>
      {handoff ? (
        <p className={SMALL} role="status">
          {phase === "preparing"
            ? "Getting your account ready…"
            : "Everything is ready. Head back to enjoy the platform."}
        </p>
      ) : null}
      <button type="button" className={`${PRIMARY} max-w-xs`} onClick={goToPortfolio}>
        {handoff && phase === "preparing" ? "Getting ready…" : "Go to your portfolio"}
        <ArrowRightIcon size={15} />
      </button>
    </article>
  );
}

// For someone who has never used the app. Two steps on purpose: starting fresh
// can't be undone, and anyone who HAS an old account must connect it instead,
// or its balances can never be brought across.
function StartFresh({
  pending,
  error,
  run,
}: {
  pending: boolean;
  error: unknown;
  run: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className={`${LINK} self-start`}>
        I have never used {BRAND} before
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className={NOTICE.warn}>
        Starting fresh means you can&apos;t connect an old account later. If you have ever signed in
        before, sign in to that account above instead, or its balances can&apos;t be brought across.
      </p>
      <div className="flex gap-3">
        <button type="button" disabled={pending} onClick={run} className={PRIMARY}>
          {pending ? "Setting up…" : "Start fresh"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={SECONDARY}>
          Cancel
        </button>
      </div>
      {error ? (
        <p role="alert" className={NOTICE.error}>
          {linkErrorMessage(error)}
        </p>
      ) : null}
    </div>
  );
}

function AccountPathChoice({
  pending,
  error,
  onMigrate,
  onStartFresh,
}: {
  pending: boolean;
  error: unknown;
  onMigrate: () => void;
  onStartFresh: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <article className={PANEL}>
      <div className="flex flex-col gap-3">
        <div className={KICKER}>Welcome</div>
        <h2 className={TITLE}>How should we set up your account?</h2>
        <p className={BODY}>
          If you’ve used Ark before, sign in with your original account to connect it to your new
          login.
        </p>
      </div>

      <div className="grid min-w-0 gap-3 @min-[38rem]/panel:grid-cols-2">
        <button
          type="button"
          onClick={onMigrate}
          className={`${SECONDARY} min-w-0 justify-between gap-3 rounded-2xl px-4 [&>svg]:shrink-0`}
        >
          <span className="flex min-w-0 flex-col items-start gap-1 text-left">
            <span className="font-semibold text-white">I’ve used Ark before</span>
            <span className="text-[12px] text-white/45">
              Reconnect your existing account, even if you’ve already upgraded your wallet.
            </span>
          </span>
          <ArrowRightIcon size={15} />
        </button>

        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className={`${PRIMARY} min-w-0 justify-between gap-3 rounded-2xl px-4 [&>svg]:shrink-0`}
          >
            <span className="flex min-w-0 flex-col items-start gap-1 text-left">
              <span className="font-semibold">I&apos;m new here</span>
              <span className="text-[12px] text-black/60">Create a fresh account</span>
            </span>
            <ArrowRightIcon size={15} />
          </button>
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl border border-amber-200/20 bg-amber-200/8 p-4">
            <p className="text-[13px] leading-snug text-white/75">
              Choose this only if you have never had a {BRAND} account. Existing balances cannot be
              connected after starting fresh.
            </p>
            <div className="grid grid-cols-2 gap-2 [&>button]:px-2">
              <button type="button" disabled={pending} onClick={onStartFresh} className={PRIMARY}>
                {pending ? "Creating…" : "Confirm"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={SECONDARY}>
                Back
              </button>
            </div>
          </div>
        )}
      </div>

      {error ? (
        <p role="alert" className={NOTICE.error}>
          {linkErrorMessage(error)}
        </p>
      ) : null}
    </article>
  );
}
