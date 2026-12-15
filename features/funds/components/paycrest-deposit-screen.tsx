"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SheetNav } from "@/components/ui/sheet-nav";
import { useModalScreen } from "@/components/ui/modal-shell";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import { SuccessModal } from "@/components/ui/success-modal";
import { FormFeedback, asError, type Feedback } from "@/components/ui/form-feedback";
import { useAuthSession } from "@/hooks/use-auth-session";
import { usePortfolio } from "@/hooks/use-portfolio";
import {
  paycrestReference,
  useCreatePaycrestOnramp,
  usePaycrestCorridors,
  usePaycrestOrder,
} from "@/hooks/use-paycrest";
import { copyText } from "@/lib/clipboard";
import { friendlyError } from "@/lib/errors";
import { formatUnits, groupDecimal, parseUnits } from "@/lib/paycrest/amounts";
import {
  paycrestProgress,
  type PaycrestFiatDeposit,
  type PaycrestIdType,
  type PaycrestOrder,
} from "@/lib/paycrest/types";
import {
  corridorFor,
  defaultIdType,
  formatFiatText,
  idTypeLabel,
  PAYCREST_CORRIDORS,
} from "@/lib/paycrest/corridors";
import { isAdult, isValidIdNumber, normalizeCorridorPhone } from "@/lib/paycrest/kyc";
import { DateField } from "@/features/funds/components/kyc/date-field";
import {
  PaycrestAccountField,
  type ResolvedAccount,
} from "@/features/funds/components/paycrest-account-field";

const AMOUNT_INPUT = /^\d*\.?\d{0,2}$/;

const BOX =
  "focus-within:border-accent/45 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#1b1b1b] px-4 py-3.5 transition-colors";
const INPUT =
  "w-full bg-transparent font-sans text-[14px] text-white outline-none placeholder:text-white/40";
const STEP_ACCENT = "#FEE067";
const DRAFT_KEY = "wsws.paycrest.deposit.v1";

type DepositStep = 1 | 2 | 3 | 4;

interface DepositDraft {
  step: DepositStep;
  currency: string;
  amountInput: string;
  account: ResolvedAccount | null;
  birthDate: string;
  idType: PaycrestIdType;
  idNumber: string;
  phone: string;
  order: PaycrestOrder | null;
}

const EMPTY_DRAFT: DepositDraft = {
  step: 1,
  currency: "NGN",
  amountInput: "",
  account: null,
  birthDate: "",
  idType: "BVN",
  idNumber: "",
  phone: "",
  order: null,
};

function readDraft(): DepositDraft {
  if (typeof window === "undefined") return EMPTY_DRAFT;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_DRAFT;
    const parsed = JSON.parse(raw) as Partial<DepositDraft>;
    const currency = parsed.currency && corridorFor(parsed.currency) ? parsed.currency : "NGN";
    const corridor = corridorFor(currency) ?? PAYCREST_CORRIDORS.NGN;
    const idType =
      parsed.idType && corridor.idTypes.includes(parsed.idType)
        ? parsed.idType
        : defaultIdType(currency);
    return {
      ...EMPTY_DRAFT,
      ...parsed,
      step: parsed.step && parsed.step >= 1 && parsed.step <= 4 ? parsed.step : 1,
      currency,
      idType,
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      account: parsed.account ?? null,
      order: parsed.order ?? null,
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function writeDraft(draft: DepositDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Private browsing or a full storage quota should not block funding.
  }
}

// Add USDC on Base from a local bank or mobile-money account over Paycrest.
// Paycrest requires the customer's KYC on every deposit: the verified name on
// their own refund account is the KYC full name (Paycrest rejects a mismatch
// anyway), plus date of birth and the corridor's identity document. They are
// sent with the order and kept in the browser draft so a refresh does not
// erase an in-progress funding flow. The order returns a virtual account or
// payment request; the user pays the exact amount into it and the USDC arrives
// in their wallet.
export function PaycrestDepositScreen({ onBack }: { onBack: () => void }) {
  const t = useTranslations("paycrest");
  useModalScreen({ back: onBack, fullScreen: true });
  const { evmAddress } = useAuthSession();
  const { refetchFresh } = usePortfolio();
  const create = useCreatePaycrestOnramp();
  const corridors = usePaycrestCorridors();
  const [draft, setDraft] = useState<DepositDraft>(readDraft);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);

  useEffect(() => writeDraft(draft), [draft]);

  const corridor = corridorFor(draft.currency) ?? PAYCREST_CORRIDORS.NGN;
  const onrampCurrencies = (corridors.data ?? []).filter((c) => c.onramp);
  const currencyOptions =
    onrampCurrencies.length > 0
      ? onrampCurrencies
      : [
          {
            code: "NGN",
            name: "Nigerian Naira",
            symbol: "₦",
            decimals: 2,
            onramp: true,
            offramp: false,
          },
        ];

  const update = useCallback((next: Partial<DepositDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  }, []);
  const handleAccountChange = useCallback(
    (account: ResolvedAccount | null) => update({ account }),
    [update]
  );

  const status = usePaycrestOrder(draft.order?.id ?? null, "onramp");
  const live = status.data ?? draft.order;

  const amountUnits = parseUnits(draft.amountInput || "0", corridor.decimals) ?? 0n;
  const adult = isAdult(draft.birthDate);
  const idValid = isValidIdNumber(draft.currency, draft.idType, draft.idNumber);
  const phoneE164 = corridor.phoneRequired
    ? normalizeCorridorPhone(draft.currency, draft.phone)
    : null;
  const phoneValid = !corridor.phoneRequired || phoneE164 !== null;
  const ready =
    amountUnits > 0n &&
    Boolean(draft.account) &&
    adult &&
    idValid &&
    phoneValid &&
    Boolean(evmAddress) &&
    !create.isPending;

  const changeCurrency = (next: string) => {
    setFeedback(null);
    update({
      currency: next,
      amountInput: "",
      account: null,
      idType: defaultIdType(next),
      idNumber: "",
      phone: "",
      order: null,
      step: 1,
    });
  };

  const submit = async () => {
    if (!ready || !draft.account) {
      setFeedback(asError(t("createFailed")));
      return;
    }
    const normalizedPhone = corridor.phoneRequired
      ? normalizeCorridorPhone(draft.currency, draft.phone)
      : null;
    if (corridor.phoneRequired && !normalizedPhone) {
      setFeedback(asError("Enter a valid phone number for this country."));
      return;
    }
    setFeedback(null);
    try {
      const created = await create.mutateAsync({
        amount: formatUnits(amountUnits, corridor.decimals),
        token: "USDC",
        currency: draft.currency,
        refundAccount: {
          institution: draft.account.institution,
          accountIdentifier: draft.account.accountIdentifier,
          accountName: draft.account.accountName,
        },
        kyc: {
          fullName: draft.account.accountName,
          birthDate: draft.birthDate,
          idType: draft.idType,
          idNumber: draft.idNumber,
          ...(normalizedPhone ? { phoneE164: normalizedPhone } : {}),
        },
        reference: paycrestReference("onramp"),
      });
      if (created.deposit?.kind !== "fiat") {
        setFeedback(asError(t("unexpectedDeposit")));
        return;
      }
      update({ order: created });
    } catch (e) {
      setFeedback(asError(friendlyError(e, t("createFailed"))));
    }
  };

  // The deposit instructions stay on screen for the life of the order. The
  // first response carries them; later polls may not, so keep the first.
  const deposit = draft.order?.deposit?.kind === "fiat" ? draft.order.deposit : null;
  const liveProgress = live && deposit ? paycrestProgress(live.status, "onramp") : null;
  const syncedOrder = useRef<string | null>(null);
  const notifiedOrder = useRef<string | null>(null);
  useEffect(() => {
    if (liveProgress !== "paid" || !live?.id || syncedOrder.current === live.id) return;
    syncedOrder.current = live.id;
    // Paycrest marks settled only after the Base transaction confirms. Bypass
    // the server snapshot cache so the balance updates without waiting for TTL.
    void refetchFresh(["base-mainnet"]);
  }, [liveProgress, live?.id, refetchFresh]);
  useEffect(() => {
    if (liveProgress !== "paid" || !live?.id || notifiedOrder.current === live.id) return;
    notifiedOrder.current = live.id;
    setSuccessOpen(true);
  }, [liveProgress, live?.id]);
  const finishDeposit = () => {
    setSuccessOpen(false);
    void refetchFresh(["base-mainnet"]);
    update({ order: null, step: 1 });
    onBack();
  };
  if (live && deposit) {
    return (
      <>
        <DepositInstructions
          deposit={deposit}
          currency={draft.currency}
          progress={liveProgress ?? paycrestProgress(live.status, "onramp")}
          statusError={status.isError}
          usdc={live.amount}
          onFinish={finishDeposit}
          onDismiss={onBack}
        />
        <SuccessModal open={successOpen} title="Deposit successful" onDone={finishDeposit}>
          {`Your deposit was successful. ${groupDecimal(live.amount)} USDC is now in your wallet.`}
        </SuccessModal>
      </>
    );
  }

  const goBack = () => update({ step: draft.step === 1 ? 1 : ((draft.step - 1) as DepositStep) });
  const continueStep = () => update({ step: (draft.step + 1) as DepositStep });
  const canContinue =
    draft.step === 1
      ? amountUnits > 0n
      : draft.step === 2
        ? Boolean(draft.account)
        : draft.step === 3
          ? adult
          : idValid && phoneValid;

  return (
    <div className="pb-2">
      <SheetNav
        title={t("depositTitle")}
        subtitle="Add money from your bank or mobile money account."
        onBack={draft.step === 1 ? onBack : goBack}
      />
      <div className="mb-6 flex items-center gap-2" aria-label={`Step ${draft.step} of 4`}>
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className="h-1.5 flex-1 rounded-full transition-colors"
            style={{ backgroundColor: step <= draft.step ? STEP_ACCENT : "rgba(255,255,255,.14)" }}
          />
        ))}
        <span className="ml-1 text-[12px] font-medium text-white/55">{draft.step} of 4</span>
      </div>

      {draft.step === 1 ? (
        <Step
          title="How much do you want to add?"
          body="Choose the amount you want to send from your bank or mobile money account."
        >
          <div className="mb-4">
            <label
              htmlFor="paycrest-deposit-currency"
              className="mb-1.5 block text-[12px] font-medium tracking-[0.02em] text-white/45 uppercase"
            >
              Currency
            </label>
            <select
              id="paycrest-deposit-currency"
              aria-label="Currency"
              value={draft.currency}
              disabled={create.isPending}
              onChange={(e) => changeCurrency(e.target.value)}
              className="focus:border-accent/45 w-full cursor-pointer rounded-2xl border border-white/15 bg-[#1b1b1b] px-4 py-3.5 font-sans text-[14px] text-white outline-none"
            >
              {currencyOptions.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="rounded-2xl border border-white/15 bg-[#1b1b1b] px-5 pt-4 pb-5">
            <div className="mb-3 text-[13.5px] font-medium text-white/50">
              Amount ({draft.currency})
            </div>
            <input
              inputMode="decimal"
              value={draft.amountInput}
              aria-label={`Amount (${draft.currency})`}
              disabled={create.isPending}
              onChange={(e) => {
                const raw = e.target.value.replace(/,/g, "");
                if (AMOUNT_INPUT.test(raw)) {
                  setFeedback(null);
                  update({ amountInput: raw });
                }
              }}
              placeholder="0"
              className="ws-display tnum w-full border-none bg-transparent text-[38px] text-white outline-none placeholder:text-white/40"
            />
          </div>
        </Step>
      ) : draft.step === 2 ? (
        <Step
          title="Your bank or mobile money account"
          body="Use an account that belongs to you so your payment can be matched safely."
        >
          <div className="rounded-2xl border border-white/12 bg-[#1b1b1b] p-4">
            <div className="mb-3 text-[13px] font-medium text-white/70">
              Your bank or mobile money account
            </div>
            <PaycrestAccountField
              key={draft.currency}
              currency={draft.currency}
              initialAccount={draft.account}
              onChange={handleAccountChange}
              disabled={create.isPending}
            />
            <p className="mt-4 text-[12.5px] leading-[1.5] text-white/60">
              Pay from this account. It must be in your own name, and refunds come back here.
            </p>
          </div>
        </Step>
      ) : draft.step === 3 ? (
        <Step title="Your date of birth" body="Enter your date of birth to continue.">
          <DateField
            label="Date of birth"
            required
            value={draft.birthDate}
            error={draft.birthDate && !adult ? "You must be 18 or over." : null}
            onChange={(birthDate) => update({ birthDate })}
            disabled={create.isPending}
          />
        </Step>
      ) : (
        <Step
          title={draft.currency === "NGN" ? "Your BVN or NIN" : "Your identity document"}
          body={
            draft.currency === "NGN"
              ? "Choose one and enter the number linked to your identity."
              : "Choose a document and enter the number linked to your identity."
          }
        >
          <div className="flex flex-col gap-3">
            <div className="flex gap-2" role="radiogroup" aria-label="ID type">
              {corridor.idTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={draft.idType === type}
                  onClick={() => update({ idType: type, idNumber: "" })}
                  className="flex-1 cursor-pointer rounded-full border px-3 py-2.5 text-[13px] font-medium transition-colors"
                  style={
                    draft.idType === type
                      ? { borderColor: STEP_ACCENT, backgroundColor: STEP_ACCENT, color: "#000" }
                      : undefined
                  }
                >
                  {idTypeLabel(draft.currency, type)}
                </button>
              ))}
            </div>
            <label className={BOX}>
              <input
                inputMode={draft.currency === "NGN" ? "numeric" : "text"}
                autoComplete="off"
                value={draft.idNumber}
                disabled={create.isPending}
                onChange={(e) => {
                  const next =
                    draft.currency === "NGN"
                      ? e.target.value.replace(/\D/g, "").slice(0, 11)
                      : e.target.value.replace(/[^A-Za-z0-9-]/g, "").slice(0, 32);
                  update({ idNumber: next });
                }}
                placeholder={
                  draft.currency === "NGN"
                    ? draft.idType === "BVN"
                      ? "11-digit BVN"
                      : "11-digit NIN"
                    : `${idTypeLabel(draft.currency, draft.idType)} number`
                }
                aria-label={
                  draft.currency === "NGN"
                    ? draft.idType === "BVN"
                      ? "11-digit BVN"
                      : "11-digit NIN"
                    : `${idTypeLabel(draft.currency, draft.idType)} number`
                }
                className={`tnum ${INPUT}`}
              />
            </label>
            {corridor.phoneRequired ? (
              <div>
                <div className="mb-1.5 text-[12px] font-medium tracking-[0.02em] text-white/45 uppercase">
                  Phone number <span className="text-accent">*</span>
                </div>
                <label className={BOX}>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={draft.phone}
                    disabled={create.isPending}
                    onChange={(e) =>
                      update({
                        phone: e.target.value.replace(/[^\d+]/g, "").slice(0, 16),
                      })
                    }
                    placeholder="+254712345678"
                    aria-label="Phone number"
                    className={`tnum ${INPUT}`}
                  />
                </label>
                <p className="mt-1.5 text-[12px] text-white/45">
                  Paycrest sends the payment prompt to this mobile number.
                </p>
                {draft.phone && !phoneValid ? (
                  <span className="text-down mt-1.5 block text-[12px]">
                    Enter a valid Kenyan phone number, e.g. 0712345678 or +254712345678.
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </Step>
      )}

      <FormFeedback feedback={feedback} />
      <button
        onClick={draft.step === 4 ? submit : continueStep}
        disabled={!canContinue || (draft.step === 4 && (!ready || create.isPending))}
        className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-black font-sans text-[15px] font-semibold text-[#FEE067] ring-1 ring-[#FEE067]/35 hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {create.isPending ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-[#FEE067]" />
            Getting payment details…
          </>
        ) : draft.step === 4 ? (
          "Get payment details"
        ) : (
          "Continue"
        )}
      </button>
    </div>
  );
}

function Step({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="ws-display text-[24px] tracking-[-0.01em]">{title}</div>
      <p className="mt-2 mb-5 text-[13.5px] leading-[1.5] text-white/60">{body}</p>
      {children}
    </div>
  );
}

function CopyRow({ label, value, display }: { label: string; value: string; display?: string }) {
  const t = useTranslations("paycrest");
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/8 py-3 last:border-0">
      <div className="min-w-0">
        <div className="text-[12px] text-white/45">{label}</div>
        <div className="tnum mt-0.5 truncate text-[15px] font-medium text-white">
          {display ?? value}
        </div>
      </div>
      <button
        type="button"
        aria-label={t("copy", { label })}
        onClick={async () => {
          if (await copyText(value)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        }}
        className="shrink-0 cursor-pointer rounded-full border border-white/12 p-2 text-white/70 hover:text-white"
      >
        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
      </button>
    </div>
  );
}

function DepositInstructions({
  deposit,
  currency,
  progress,
  statusError,
  usdc,
  onFinish,
  onDismiss,
}: {
  deposit: PaycrestFiatDeposit;
  currency: string;
  progress: ReturnType<typeof paycrestProgress>;
  statusError: boolean;
  usdc: string;
  onFinish: () => void;
  onDismiss: () => void;
}) {
  const t = useTranslations("paycrest");
  const deadline = new Date(deposit.validUntil);
  const deadlineText = Number.isNaN(deadline.getTime())
    ? deposit.validUntil
    : deadline.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  if (
    progress === "paid" ||
    progress === "refunded" ||
    progress === "expired" ||
    progress === "failed"
  ) {
    const title =
      progress === "paid"
        ? t("depositPaidTitle")
        : progress === "refunded"
          ? t("refundedTitle")
          : t("expiredTitle");
    const body =
      progress === "paid"
        ? t("depositPaidBody", { amount: groupDecimal(usdc) })
        : progress === "refunded"
          ? t("depositRefundedBody")
          : t("depositExpiredBody");
    return (
      <div className="px-1 py-2 text-center">
        <span className="bg-accent/14 text-accent inline-grid h-[56px] w-[56px] place-items-center rounded-full">
          <CheckIcon size={26} />
        </span>
        <div className="ws-display mt-4 text-[21px]">{title}</div>
        <p className="mx-auto mt-2 max-w-[34ch] text-[13.5px] leading-[1.55] text-white/60">
          {body}
        </p>
        <button
          onClick={onFinish}
          className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-white font-sans text-[15px] font-semibold text-[#181818] hover:opacity-90"
        >
          {t("finish")}
        </button>
      </div>
    );
  }

  return (
    <div>
      <SheetNav title={t("payTitle")} subtitle={t("paySubtitle", { time: deadlineText })} />
      <div className="mt-6 rounded-2xl border border-white/15 bg-[#1b1b1b] px-5 py-2">
        <CopyRow
          label={t("payAmount")}
          value={deposit.amountToTransfer}
          display={formatFiatText(deposit.amountToTransfer, currency)}
        />
        <CopyRow label={t("payAccountNumber")} value={deposit.accountIdentifier} />
        <CopyRow label={t("payBank")} value={deposit.institution} />
        <CopyRow label={t("payAccountName")} value={deposit.accountName} />
      </div>
      <p className="mt-3 text-[12.5px] leading-[1.55] text-white/55">
        {t("payExactNote", { usdc: groupDecimal(usdc) })}
      </p>
      <p className="mt-2 text-[12.5px] leading-[1.55] text-white/55">{t("payOwnAccountNote")}</p>
      <p className="mt-2 text-[12.5px] leading-[1.55] text-white/55">
        Send the exact amount once. If you have already sent a second transfer, contact support
        before sending again.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3 text-[13px] text-white/55">
        <span
          role="status"
          aria-label={t("waitingForPayment")}
          className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-[#7ce7b0]"
        />
        {progress === "processing" ? t("paymentReceived") : t("waitingForPayment")}
      </div>
      {statusError ? (
        <p className="mt-2 text-center text-[12.5px] text-white/45">{t("statusUnavailable")}</p>
      ) : null}
      <button
        onClick={onDismiss}
        className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 font-sans text-[15px] font-semibold text-white hover:bg-white/10"
      >
        {t("done")}
      </button>
    </div>
  );
}
