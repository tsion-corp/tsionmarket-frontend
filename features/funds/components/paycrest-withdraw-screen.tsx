"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SheetNav } from "@/components/ui/sheet-nav";
import { useModalScreen } from "@/components/ui/modal-shell";
import { ArrowUpRightIcon, CheckIcon } from "@/components/ui/icons";
import { SuccessModal } from "@/components/ui/success-modal";
import { showGlobalSuccessModal } from "@/components/ui/global-success-modal";
import { FormFeedback, asError, asNotice, type Feedback } from "@/components/ui/form-feedback";
import { useAuthSession } from "@/hooks/use-auth-session";
import { usePortfolio } from "@/hooks/use-portfolio";
import { useSendToken } from "@/hooks/use-withdraw";
import { isSubmittedEvmOperationError } from "@/lib/trade/sponsor";
import { requestWalletUnlock } from "@/lib/signer/unlock-request";
import {
  paycrestReference,
  useCreatePaycrestOfframp,
  usePaycrestCorridors,
  usePaycrestOrder,
  usePaycrestQuote,
} from "@/hooks/use-paycrest";
import { SETTLE_CHAINS } from "@/lib/deposit";
import { friendlyError } from "@/lib/errors";
import {
  fiatForToken,
  formatUnits,
  groupDecimal,
  parseUnits,
  tokenForFiatCeil,
} from "@/lib/paycrest/amounts";
import { paycrestProgress, type PaycrestOrder } from "@/lib/paycrest/types";
import { corridorFor, formatFiatUnits, PAYCREST_CORRIDORS } from "@/lib/paycrest/corridors";
import {
  PaycrestAccountField,
  type ResolvedAccount,
} from "@/features/funds/components/paycrest-account-field";

const BASE = SETTLE_CHAINS.base;
const AMOUNT_INPUT = /^\d*\.?\d{0,6}$/;
const FIAT_AMOUNT_INPUT = /^\d*\.?\d{0,2}$/;
// Paycrest's sell route has no provider below ~0.5 USDC on Base; pre-check
// here so a tiny amount never sends a doomed /rates request and gets a 404.
const MIN_WITHDRAW_USDC_UNITS = 500_000n;

type SendStatus = "idle" | "sending" | "sent" | "confirming" | "failed";

// Withdraw USDC on Base to a local bank or mobile-money account over Paycrest.
// The user picks a corridor, picks and verifies an account, enters a USDC
// amount (the live sell rate shows the local-currency estimate), and the app
// opens an order, then sends exactly the order's amountToTransfer to its
// receive address. Paycrest pays the destination and the order is polled until
// it is paid, refunded or expired.
export function PaycrestWithdrawScreen({
  onBack,
  onSuccess,
}: {
  onBack: () => void;
  /** Closes the whole withdrawal sheet; the app-level success modal stays up. */
  onSuccess?: () => void;
}) {
  const t = useTranslations("paycrest");
  useModalScreen({ back: onBack, fullScreen: true });
  const { evmAddress } = useAuthSession();
  const { tokens, refetchFresh } = usePortfolio();
  const { sendToken } = useSendToken();
  const create = useCreatePaycrestOfframp();
  const corridors = usePaycrestCorridors();

  const [currency, setCurrency] = useState("NGN");
  const [inputCurrency, setInputCurrency] = useState<"USDC" | "FIAT">("USDC");
  const [account, setAccount] = useState<ResolvedAccount | null>(null);
  const [amountInput, setAmountInput] = useState("");
  const [order, setOrder] = useState<PaycrestOrder | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [sendStatus, setSendStatus] = useState<SendStatus>("idle");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [successDismissed, setSuccessDismissed] = useState(false);
  // Keep one idempotency reference per create attempt; a retry after a failed
  // request reuses it so Paycrest cannot open two orders for the same tap.
  const referenceRef = useRef<string | null>(null);
  const submitLock = useRef(false);
  const sendLock = useRef(false);

  const corridor = corridorFor(currency) ?? PAYCREST_CORRIDORS.NGN;
  const offrampCurrencies = (corridors.data ?? []).filter((c) => c.offramp);
  const currencyOptions =
    offrampCurrencies.length > 0
      ? offrampCurrencies
      : [
          {
            code: "NGN",
            name: "Nigerian Naira",
            symbol: "₦",
            decimals: 2,
            onramp: false,
            offramp: true,
          },
        ];

  const usdc = tokens.find(
    (tk) => tk.network === BASE.alchemyNetwork && tk.symbol.toUpperCase() === "USDC"
  );
  const balanceUnits = usdc ? BigInt(usdc.rawBalance) : 0n;

  const fiatInput = inputCurrency === "FIAT";
  const inputDecimals = fiatInput ? corridor.decimals : BASE.decimals;
  const parsedInput = parseUnits(amountInput || "0", inputDecimals);
  const hasAmount = parsedInput !== null && parsedInput > 0n;

  // In fiat-input mode a 1-USDC probe gives the live sell rate so the fiat
  // amount can be turned into the exact USDC amount we will quote/withdraw.
  const probeQuote = usePaycrestQuote("USDC", fiatInput ? "1" : null, currency);
  const probeSell = probeQuote.data?.sell ?? null;
  const usdcUnits = fiatInput
    ? hasAmount && probeSell
      ? (tokenForFiatCeil(parsedInput!, corridor.decimals, probeSell.rate, BASE.decimals) ?? 0n)
      : 0n
    : hasAmount
      ? parsedInput!
      : 0n;
  const usdcAmountInput = usdcUnits > 0n ? formatUnits(usdcUnits, BASE.decimals) : null;
  const belowMinimum = hasAmount && usdcUnits > 0n && usdcUnits < MIN_WITHDRAW_USDC_UNITS;
  const overBalance = usdcUnits > balanceUnits;
  const rateReady = !fiatInput || probeSell !== null;
  const validAmount = hasAmount && usdcUnits > 0n && !overBalance && !belowMinimum && rateReady;

  const quote = usePaycrestQuote("USDC", validAmount ? usdcAmountInput : null, currency);
  const sell = validAmount ? (quote.data?.sell ?? null) : null;
  const estimate = sell
    ? fiatForToken(usdcUnits, BASE.decimals, sell.rate, corridor.decimals)
    : null;
  const quoteBusy =
    (fiatInput && probeQuote.isPending && !probeSell) || (validAmount && quote.isPending && !sell);
  const quoteError = quote.error instanceof Error ? quote.error.message : "";
  const quoteErrorIsMinimum = /no provider|minimum|too low|too small/i.test(quoteError);

  // Poll from the moment the order exists: the transfer hash is not the only
  // thing that can confirm settlement, and starting only after txHash left a
  // failed send with no status updates at all.
  const status = usePaycrestOrder(order?.id ?? null, "offramp");
  const live = status.data ?? order;
  const liveProgress = live ? paycrestProgress(live.status, "offramp") : null;
  const syncedOrder = useRef<string | null>(null);
  const notifiedOrder = useRef<string | null>(null);

  /** Send the order's exact deposit to Paycrest; retrying reuses the order. */
  const sendDepositForOrder = async (target: PaycrestOrder) => {
    if (sendLock.current) return;
    const deposit = target.deposit;
    // The proxy guarantees a crypto deposit; these guard what we then send.
    if (
      deposit?.kind !== "crypto" ||
      deposit.network !== "base" ||
      deposit.currency.toUpperCase() !== "USDC" ||
      deposit.memo
    ) {
      setSendStatus("failed");
      setFeedback(asError(t("unexpectedDeposit")));
      return;
    }
    const toSend = parseUnits(deposit.amountToTransfer, BASE.decimals);
    if (toSend === null || toSend <= 0n) {
      setSendStatus("failed");
      setFeedback(asError(t("unexpectedDeposit")));
      return;
    }
    if (toSend > balanceUnits) {
      setSendStatus("failed");
      setFeedback(
        asError(t("feesOverBalance", { amount: groupDecimal(formatUnits(toSend, BASE.decimals)) }))
      );
      return;
    }
    sendLock.current = true;
    setFeedback(null);
    setSendStatus("sending");
    try {
      const hash = await sendToken({
        network: BASE.alchemyNetwork,
        tokenAddress: BASE.usdc,
        decimals: BASE.decimals,
        to: deposit.receiveAddress,
        amount: toSend,
      });
      setTxHash(hash);
      setSendStatus("sent");
    } catch (e) {
      if (isSubmittedEvmOperationError(e)) {
        // The user operation reached the bundler; its receipt just timed out.
        // Never invite a second send here — polling the order catches it.
        setSendStatus("confirming");
        setFeedback(asNotice(t("sendUnconfirmed")));
      } else {
        const raw = e instanceof Error ? e.message : String(e);
        if (/locked|unlock/i.test(raw)) requestWalletUnlock();
        setSendStatus("failed");
        setFeedback(
          asError(friendlyError(e, "We couldn't start the transfer. Nothing left your wallet."))
        );
      }
    } finally {
      sendLock.current = false;
    }
  };

  const handleAccountChange = useCallback((next: ResolvedAccount | null) => {
    referenceRef.current = null;
    setAccount(next);
  }, []);

  useEffect(() => {
    if (liveProgress !== "paid" || !live?.id || syncedOrder.current === live.id) return;
    syncedOrder.current = live.id;
    // The payout is confirmed; bypass the server snapshot cache so the spent
    // USDC disappears from the balance without waiting for the TTL.
    void refetchFresh(["base-mainnet"]);
  }, [liveProgress, live?.id, refetchFresh]);

  useEffect(() => {
    if (liveProgress !== "paid" || !live?.id || notifiedOrder.current === live.id) return;
    notifiedOrder.current = live.id;
    const successRate = live.rate ?? sell?.rate ?? null;
    const successUsdc = parseUnits(live.amount, BASE.decimals);
    const successFiat =
      successUsdc !== null && successRate
        ? fiatForToken(successUsdc, BASE.decimals, successRate, corridor.decimals)
        : estimate;
    const amount = successFiat !== null ? formatFiatUnits(successFiat, currency) : "";
    if (onSuccess) {
      // Close the entire withdrawal sheet. The success modal is hosted above
      // the app, so it stays visible after this screen unmounts.
      showGlobalSuccessModal({
        eyebrow: "Withdrawal complete",
        title: "Money sent! 🎉",
        message: "Your money has been sent to your local bank. Kindly enjoy your money.",
        detail: amount ? `${amount} sent to your bank` : undefined,
      });
      onSuccess();
    }
  }, [
    liveProgress,
    live?.id,
    live?.amount,
    live?.rate,
    sell?.rate,
    corridor.decimals,
    currency,
    estimate,
    onSuccess,
  ]);

  const submit = async () => {
    if (!account || !validAmount || !evmAddress || !sell || submitLock.current) return;
    submitLock.current = true;
    setFeedback(null);
    setSubmitting(true);
    let created: PaycrestOrder;
    try {
      const reference = (referenceRef.current ??= paycrestReference("offramp"));
      created = await create.mutateAsync({
        amount: formatUnits(usdcUnits, BASE.decimals),
        token: "USDC",
        currency,
        rate: sell.rate,
        providerIds: sell.providerIds,
        recipient: {
          institution: account.institution,
          accountIdentifier: account.accountIdentifier,
          accountName: account.accountName,
          // Shown on the bank statement; one fixed label in every locale.
          memo: "Ark withdrawal",
          ...(currency === "KES" && account.institutionType === "mobile_money"
            ? { metadata: { channel: "Mobile" as const } }
            : {}),
        },
        reference,
      });
      referenceRef.current = null;
    } catch (e) {
      setFeedback(asError(friendlyError(e, t("createFailed"))));
      return;
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
    const deposit = created.deposit;
    // The proxy guarantees a crypto deposit; these guard what we then send.
    if (
      deposit?.kind !== "crypto" ||
      deposit.network !== "base" ||
      deposit.currency.toUpperCase() !== "USDC" ||
      deposit.memo
    ) {
      setFeedback(asError(t("unexpectedDeposit")));
      return;
    }
    const toSend = parseUnits(deposit.amountToTransfer, BASE.decimals);
    if (toSend === null || toSend <= 0n) {
      setFeedback(asError(t("unexpectedDeposit")));
      return;
    }
    if (toSend > balanceUnits) {
      setFeedback(
        asError(t("feesOverBalance", { amount: groupDecimal(formatUnits(toSend, BASE.decimals)) }))
      );
      return;
    }
    // From here on this order owns the screen: the form unmounts so a second
    // Withdraw tap cannot create and fund another order.
    setOrder(created);
    await sendDepositForOrder(created);
  };

  const switchInputCurrency = (next: "USDC" | "FIAT") => {
    if (next === inputCurrency) return;
    referenceRef.current = null;
    setFeedback(null);
    const rate = sell?.rate ?? probeSell?.rate;
    if (!rate || !hasAmount) {
      setAmountInput("");
      setInputCurrency(next);
      return;
    }
    if (next === "FIAT") {
      const fiatUnits = fiatForToken(usdcUnits, BASE.decimals, rate, corridor.decimals);
      setAmountInput(fiatUnits !== null ? formatUnits(fiatUnits, corridor.decimals) : "");
    } else {
      const tokenUnits = tokenForFiatCeil(parsedInput!, corridor.decimals, rate, BASE.decimals);
      setAmountInput(tokenUnits !== null ? formatUnits(tokenUnits, BASE.decimals) : "");
    }
    setInputCurrency(next);
  };

  const finishWithdrawal = () => {
    setSuccessDismissed(true);
    void refetchFresh(["base-mainnet"]);
    onBack();
  };

  if (order && live) {
    const progress = paycrestProgress(live.status, "offramp");
    const successRate = live.rate ?? sell?.rate ?? null;
    const successUsdc = parseUnits(live.amount, BASE.decimals);
    const successFiat =
      successUsdc !== null && successRate
        ? fiatForToken(successUsdc, BASE.decimals, successRate, corridor.decimals)
        : estimate;
    const amount = successFiat !== null ? formatFiatUnits(successFiat, currency) : "";
    const terminal =
      progress === "paid" ||
      progress === "refunded" ||
      progress === "expired" ||
      progress === "failed";
    const sendFailed = sendStatus === "failed" && !terminal;
    const title =
      progress === "paid"
        ? t("withdrawPaidTitle")
        : progress === "refunded"
          ? t("refundedTitle")
          : progress === "expired"
            ? t("expiredTitle")
            : sendFailed
              ? "Transfer not sent"
              : sendStatus === "confirming"
                ? "Confirming your transfer"
                : sendStatus === "sending"
                  ? "Sending your USDC"
                  : t("withdrawSentTitle");
    const body =
      progress === "paid"
        ? t("withdrawPaidBody", { amount })
        : progress === "refunded"
          ? t("withdrawRefundedBody")
          : progress === "expired"
            ? t("withdrawExpiredBody")
            : sendFailed
              ? "Nothing left your wallet. You can try sending to this order again."
              : sendStatus === "confirming"
                ? "Your transfer was submitted and is confirming on Base. We'll update this screen automatically."
                : sendStatus === "sending"
                  ? "Confirming your transfer to Paycrest. Please keep this screen open."
                  : t("withdrawSentBody", { amount });
    const showSpinner = !terminal && !sendFailed;
    return (
      <>
        <div className="px-1 py-2 text-center">
          <span
            className={
              sendFailed
                ? "inline-grid h-[56px] w-[56px] place-items-center rounded-full border border-amber-300/25 bg-amber-300/10 text-amber-200"
                : "bg-accent/14 text-accent inline-grid h-[56px] w-[56px] place-items-center rounded-full"
            }
          >
            {sendFailed ? (
              <span className="text-[24px] leading-none">!</span>
            ) : (
              <CheckIcon size={26} />
            )}
          </span>
          <div className="ws-display mt-4 text-[21px]">{title}</div>
          <p className="mx-auto mt-2 max-w-[34ch] text-[13.5px] leading-[1.55] text-white/60">
            {body}
          </p>
          <FormFeedback feedback={feedback} />
          {txHash ? (
            <a
              href={`https://basescan.org/tx/${txHash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium hover:underline"
            >
              {t("viewTransaction")}
              <ArrowUpRightIcon size={14} />
            </a>
          ) : null}
          {showSpinner ? (
            <div
              role="status"
              aria-label={t("processing")}
              className="mx-auto mt-6 h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-[#7ce7b0]"
            />
          ) : null}
          {status.isError ? (
            <p className="mt-3 text-[12.5px] text-white/50">{t("statusUnavailable")}</p>
          ) : null}
          {sendFailed ? (
            <button
              onClick={() => void sendDepositForOrder(order)}
              className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-white font-sans text-[15px] font-semibold text-[#181818] hover:opacity-90"
            >
              Try sending again
            </button>
          ) : null}
          <button
            onClick={finishWithdrawal}
            className={
              sendFailed
                ? "mt-3 flex h-12 w-full cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 font-sans text-[15px] font-semibold text-white/75 hover:bg-white/10"
                : "mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-white font-sans text-[15px] font-semibold text-[#181818] hover:opacity-90"
            }
          >
            {sendFailed ? "Cancel" : t("finish")}
          </button>
        </div>
        <SuccessModal
          open={!onSuccess && progress === "paid" && !successDismissed}
          title="Withdrawal successful"
          onDone={finishWithdrawal}
        >
          {`Your withdrawal was successful.${amount ? ` ${amount} has been sent to your account.` : ""}`}
        </SuccessModal>
      </>
    );
  }

  const ready =
    Boolean(account) && validAmount && Boolean(sell) && Boolean(evmAddress) && !submitting;

  return (
    <div>
      <SheetNav title={t("withdrawTitle")} subtitle={t("withdrawSubtitle")} />
      <div className="mt-6">
        <label
          htmlFor="paycrest-withdraw-currency"
          className="mb-1.5 block text-[12px] font-medium tracking-[0.02em] text-white/45 uppercase"
        >
          Currency
        </label>
        <select
          id="paycrest-withdraw-currency"
          aria-label="Currency"
          value={currency}
          disabled={submitting}
          onChange={(e) => {
            referenceRef.current = null;
            setCurrency(e.target.value);
            setInputCurrency("USDC");
            setAccount(null);
            setAmountInput("");
            setFeedback(null);
          }}
          className="focus:border-accent/45 w-full cursor-pointer rounded-2xl border border-white/15 bg-[#1b1b1b] px-4 py-3.5 font-sans text-[14px] text-white outline-none"
        >
          {currencyOptions.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-4">
        <PaycrestAccountField
          key={currency}
          currency={currency}
          onChange={handleAccountChange}
          disabled={submitting}
        />
      </div>

      <div className="mt-5 rounded-2xl border border-white/15 bg-[#1b1b1b] px-5 pt-4 pb-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Withdrawal amount currency"
            className="flex gap-1 rounded-full border border-white/10 bg-black/25 p-1"
          >
            {(["USDC", "FIAT"] as const).map((mode) => {
              const active = inputCurrency === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  disabled={submitting}
                  onClick={() => switchInputCurrency(mode)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    active ? "bg-white text-black" : "text-white/60 hover:text-white"
                  }`}
                >
                  {mode === "USDC" ? "USDC" : corridor.code}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              referenceRef.current = null;
              setInputCurrency("USDC");
              setAmountInput(formatUnits(balanceUnits, BASE.decimals));
            }}
            className="tnum cursor-pointer text-[12.5px] text-white/55 hover:text-white"
          >
            {t("balance", { amount: groupDecimal(formatUnits(balanceUnits, BASE.decimals)) })}
          </button>
        </div>
        <div className="mb-2 text-[12px] font-medium tracking-[0.02em] text-white/45 uppercase">
          Amount ({fiatInput ? corridor.code : "USDC"})
        </div>
        <input
          inputMode="decimal"
          value={amountInput}
          disabled={submitting}
          aria-label={fiatInput ? `Amount (${corridor.code})` : t("amountUsdc")}
          onChange={(e) => {
            const raw = e.target.value.replace(/,/g, "");
            const pattern = fiatInput ? FIAT_AMOUNT_INPUT : AMOUNT_INPUT;
            if (pattern.test(raw)) {
              referenceRef.current = null;
              setFeedback(null);
              setAmountInput(raw);
            }
          }}
          placeholder="0.00"
          className="ws-display tnum w-full border-none bg-transparent text-[38px] text-white outline-none placeholder:text-white/40"
        />
        <div className="mt-3 border-t border-white/8 pt-3 text-[13.5px] text-white/55">
          {overBalance ? (
            t("overBalance")
          ) : belowMinimum ? (
            "Minimum withdrawal is 0.5 USDC."
          ) : !hasAmount ? (
            t("enterAmount")
          ) : fiatInput && !rateReady && probeQuote.isError ? (
            <span className="text-down">{t("quoteFailed")}</span>
          ) : quoteBusy ? (
            <span className="inline-block h-4 w-40 animate-pulse rounded bg-white/8" />
          ) : !rateReady || quote.isError || !sell ? (
            <span className="text-down">
              {quoteErrorIsMinimum ? "Minimum withdrawal is 0.5 USDC." : t("quoteFailed")}
            </span>
          ) : fiatInput ? (
            <span className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <span>You send about {groupDecimal(formatUnits(usdcUnits, BASE.decimals))} USDC</span>
              <span className="tnum text-white/45">
                {estimate !== null ? `Receive ${formatFiatUnits(estimate, currency)}` : ""}
              </span>
            </span>
          ) : (
            <span className="flex justify-between gap-3">
              <span>
                {t("youReceive", {
                  amount: estimate !== null ? formatFiatUnits(estimate, currency) : "",
                })}
              </span>
              <span className="tnum text-white/45">
                {t("rateLine", { rate: `${corridor.symbol}${groupDecimal(sell.rate)}` })}
              </span>
            </span>
          )}
        </div>
      </div>
      <p className="mt-2 text-[12px] text-white/40">{t("feesNote")}</p>

      <FormFeedback feedback={feedback} />

      <button
        onClick={submit}
        disabled={!ready}
        className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white font-sans text-[15px] font-semibold text-[#181818] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#181818]/30 border-t-[#181818]" />
            {t("processing")}
          </>
        ) : (
          t("withdraw")
        )}
      </button>
    </div>
  );
}
