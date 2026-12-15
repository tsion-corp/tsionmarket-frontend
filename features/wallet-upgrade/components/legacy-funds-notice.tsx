"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuthSession } from "@/hooks/use-auth-session";
import { useHasCustomWallet } from "@/hooks/use-has-custom-wallet";
import { walletSwitchEnabled } from "@/lib/signer/preference";
import { readUpgradeEnv, walletUpgradeConfig } from "@/lib/wallet-upgrade/environment";
import { useDecaneAccount } from "../hooks/use-decane-account";
import { useMoveScan } from "../hooks/use-move-funds";
import { nothingToMove } from "../lib/move-funds";
import { markWalletUpgradeDone } from "@/lib/wallet-upgrade/visibility";
import { MoveOldMoneyFrame } from "@/components/layout/move-old-money-frame";

/**
 * Holds the app behind the one-time wallet move. The upgrade pages are the only
 * places this gate allows the person to enter; everything else stays blocked
 * until the account is ready.
 */
export function LegacyFundsNotice() {
  const config = walletUpgradeConfig(readUpgradeEnv());
  const session = useAuthSession();
  const legacy = useDecaneAccount();
  const pathname = usePathname();
  const uid = session.userId;
  const hasNew = useHasCustomWallet(uid);

  const scan = useMoveScan(
    { evm: legacy.evmAddress, solana: legacy.solanaAddress },
    config.moveFundsAvailable && hasNew && session.authenticated
  );
  const fundsEmpty = hasNew && scan.data !== undefined && nothingToMove(scan.data.plan);
  useEffect(() => {
    if (fundsEmpty && uid) markWalletUpgradeDone(uid);
  }, [fundsEmpty, uid]);

  const onOwnPage = pathname.startsWith("/upgrade") || pathname.startsWith("/legacy-wallet");
  if (
    !walletSwitchEnabled() ||
    !config.enabled ||
    !session.authenticated ||
    !uid ||
    onOwnPage ||
    !session.ready
  ) {
    return null;
  }

  const fundsLeft = hasNew && scan.data !== undefined && !nothingToMove(scan.data.plan);
  const needsWallet = !hasNew;
  if (!fundsLeft && !needsWallet) return null;

  return <WalletMoveGate fundsLeft={fundsLeft} />;
}

function WalletMoveGate({ fundsLeft }: { fundsLeft: boolean }) {
  const href = fundsLeft ? "/legacy-wallet" : "/upgrade";

  return (
    <MoveOldMoneyFrame dismissible={false} onClose={() => undefined}>
      <header>
        {/* eslint-disable-next-line @next/next/no-img-element -- supplied modal artwork */}
        <img
          src="/migrate/upgrade-top.svg"
          alt=""
          aria-hidden
          width={598}
          height={149}
          className="block aspect-[598/149] w-full object-cover"
        />
        <div className="px-[26px] pt-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- supplied wordmark */}
          <img
            src="/migrate/market-2.0.svg"
            alt="Market 2.0"
            width={140}
            height={18}
            className="mx-auto h-[18px] w-auto"
          />
          <h2 className="ws-display mt-4 text-[30px] leading-[1.08] tracking-[-0.02em] text-white md:text-[34px]">
            {fundsLeft ? "One last step" : "Let’s finish setting up your account"}
          </h2>
          <p className="mx-auto mt-3 max-w-[40ch] text-[15px] leading-[1.45] text-white/60">
            {fundsLeft
              ? "Your account is ready, but some funds are still in your previous account. Move them across to continue."
              : "We’re making a one-time update to your account so it is ready for the new WorldStreet experience."}
          </p>
        </div>
      </header>

      <div className="px-[26px] pt-5 pb-[26px]">
        <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 text-[13.5px] leading-relaxed text-white/65">
          {fundsLeft
            ? "Your funds stay yours throughout the move. This only takes a few minutes."
            : "Your current account stays safe while we set up the new one and help move everything across."}
        </div>
        <Link
          href={href}
          className="ws-pressable ws-chrome mt-5 flex w-full items-center justify-center rounded-full bg-white px-6 py-3.5 text-center text-[15px] font-semibold text-black hover:bg-white/90"
        >
          {fundsLeft ? "Move my funds" : "Continue"}
        </Link>
        <p className="mt-4 text-center text-[12px] leading-relaxed text-white/40">
          You’ll need to finish this before you can continue using the app.
        </p>
      </div>
    </MoveOldMoneyFrame>
  );
}
