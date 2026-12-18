"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { SheetNav } from "@/components/ui/sheet-nav";
import { useModalScreen } from "@/components/ui/modal-shell";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import { FormFeedback, asError, type Feedback } from "@/components/ui/form-feedback";
import { useAuthSession } from "@/hooks/use-auth-session";
import { usePortfolio } from "@/hooks/use-portfolio";
import {
  paycrestReference,
  paycrestSavedProfileKey,
  useCreatePaycrestOnramp,
  useDeletePaycrestSavedProfile,
  usePaycrestInstitutions,
  usePaycrestOrder,
  usePaycrestSavedProfile,
} from "@/hooks/use-paycrest";
import { copyText } from "@/lib/clipboard";
import { errorCode } from "@/lib/api/envelope";
import { friendlyError } from "@/lib/errors";
import { formatUnits, groupDecimal, parseUnits } from "@/lib/paycrest/amounts";
import {
  paycrestProgress,
  type PaycrestFiatDeposit,
  type PaycrestIdType,
  type PaycrestOrder,
} from "@/lib/paycrest/types";
import { isAdult } from "@/lib/paycrest/kyc";
import { DateField } from "@/features/funds/components/kyc/date-field";
import {
  PaycrestAccountField,
  type ResolvedAccount,
} from "@/features/funds/components/paycrest-account-field";

const FIAT = "NGN";
const FIAT_DECIMALS = 2;
const AMOUNT_INPUT = /^\d*\.?\d{0,2}$/;
const ID_DIGITS = 11; // BVN and NIN

const BOX =
  "focus-within:border-accent/45 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#1b1b1b] px-4 py-3.5 transition-colors";
const INPUT =
  "w-full bg-transparent font-sans text-[14px] text-white outline-none placeholder:text-white/40";
const STEP_ACCENT = "#FEE067";
const DRAFT_KEY = "wsws.paycrest.deposit.v1";

type DepositStep = 1 | 2 | 3 | 4;

interface DepositDraft {
  step: DepositStep;
  amountInput: string;
  account: ResolvedAccount | null;
  birthDate: string;
  idType: PaycrestIdType;
  idNumber: string;
  order: PaycrestOrder | null;
}

const EMPTY_DRAFT: DepositDraft = {
  step: 1,
  amountInput: "",
  account: null,
  birthDate: "",
  idType: "BVN",
  idNumber: "",
  order: null,
};

// What is safe to keep across a refresh in sessionStorage. The raw account,
// date of birth and BVN/NIN live only in component state (or on the server in
// the encrypted saved profile) and are deliberately never part of this shape.
interface StoredDepositDraft {
  step: DepositStep;
  amountInput: string;
  idType: PaycrestIdType;
  order: PaycrestOrder | null;
}

function readDraft(): DepositDraft {
  if (typeof window === "undefined") return EMPTY_DRAFT;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_DRAFT;
    const parsed = JSON.parse(raw) as Partial<StoredDepositDraft & DepositDraft>;
    // Fields from the old draft shape (`account`, `birthDate`, `idNumber`)
    // are ignored here and dropped by the next writeDraft.
    return {
      ...EMPTY_DRAFT,
      step: parsed.step && parsed.step >= 1 && parsed.step <= 4 ? parsed.step : 1,
      amountInput: typeof parsed.amountInput === "string" ? parsed.amountInput : "",
      idType: parsed.idType === "nationalID" ? "nationalID" : "BVN",
      order: parsed.order ?? null,
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function writeDraft(draft: StoredDepositDraft): void {
  try {
    const safe: StoredDepositDraft = {
      step: draft.step,
      amountInput: draft.amountInput,
      idType: draft.idType,
      order: draft.order,
    };
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(safe));
  } catch {
    // Private browsing or a full storage quota should not block funding.
  }
}

function naira(text: string): string {
  return `₦${groupDecimal(text)}`;
}

// Add USDC on Base from a Nigerian bank over Paycrest. Paycrest requires the
// customer's KYC on every deposit: the verified name on their own refund
// account is the KYC full name (Paycrest rejects a mismatch anyway), plus date
// of birth and BVN or NIN. A returning user's verified details are stored
// encrypted server-side after a successful order; the browser only sees the
// masked summary and asks the server to reuse them. Raw KYC is never written
// to sessionStorage. The order returns a virtual account; the user pays the
// exact amount into it and the USDC arrives in their wallet.
export function PaycrestDepositScreen({ onBack }: { onBack: () => void }) {
  const t = useTranslations("paycrest");
  useModalScreen({ back: onBack, fullScreen: true });
  const { evmAddress, userId } = useAuthSession();
  const { refetch: refetchPortfolio } = usePortfolio();
  const queryClient = useQueryClient();
  const create = useCreatePaycrestOnramp();
  const savedQuery = usePaycrestSavedProfile(userId ?? null);
  const deleteProfile = useDeletePaycrestSavedProfile(userId ?? null);
  const [draft, setDraft] = useState<DepositDraft>(readDraft);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);

  useEffect(() => writeDraft(draft), [draft]);

  const update = useCallback((next: Partial<DepositDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  }, []);
  const handleAccountChange = useCallback(
    (account: ResolvedAccount | null) => update({ account }),
    [update]
  );

  const status = usePaycrestOrder(draft.order?.id ?? null, "onramp");
  const live = status.data ?? draft.order;
  const savedProfile = savedQuery.data ?? null;
  const usingSaved = Boolean(savedProfile && !editingDetails);
  const totalSteps = usingSaved ? 2 : 4;
  const currentStep = (usingSaved ? Math.min(draft.step, 2) : draft.step) as DepositStep;
  const savedInstitutions = usePaycrestInstitutions(FIAT, usingSaved);

  const amountUnits = parseUnits(draft.amountInput || "0", FIAT_DECIMALS) ?? 0n;
  const adult = isAdult(draft.birthDate);
  const idValid = draft.idNumber.length === ID_DIGITS;
  const manualReady =
    amountUnits > 0n &&
    Boolean(draft.account) &&
    adult &&
    idValid &&
    Boolean(evmAddress) &&
    !create.isPending;
  const savedReady =
    amountUnits > 0n && Boolean(savedProfile) && Boolean(evmAddress) && !create.isPending;
  const ready = usingSaved ? savedReady : manualReady;

  const createOrder = async () => {
    if (amountUnits <= 0n) {
      setFeedback(asError(t("createFailed")));
      return;
    }
    if (usingSaved ? !savedProfile : !draft.account) {
      setFeedback(asError(t("createFailed")));
      return;
    }
    if (!usingSaved && (!adult || !idValid)) {
      setFeedback(asError(t("createFailed")));
      return;
    }
    setFeedback(null);
    try {
      const base = {
        amount: formatUnits(amountUnits, FIAT_DECIMALS),
        token: "USDC" as const,
        currency: FIAT,
        reference: paycrestReference("onramp"),
      };
      const created = usingSaved
        ? await create.mutateAsync({ ...base, useSavedProfile: true })
        : await create.mutateAsync({
            ...base,
            refundAccount: {
              institution: draft.account!.institution,
              accountIdentifier: draft.account!.accountIdentifier,
              accountName: draft.account!.accountName,
            },
            kyc: {
              fullName: draft.account!.accountName,
              birthDate: draft.birthDate,
              idType: draft.idType,
              idNumber: draft.idNumber,
            },
          });
      if (created.deposit?.kind !== "fiat") {
        setFeedback(asError(t("unexpectedDeposit")));
        return;
      }
      update({ order: created });
      if (userId) {
        void queryClient.invalidateQueries({ queryKey: paycrestSavedProfileKey(userId) });
      }
    } catch (e) {
      if (errorCode(e) === "SAVED_PROFILE_REQUIRED") {
        update({ order: null, step: 2 });
        setEditingDetails(true);
        if (userId) {
          void queryClient.invalidateQueries({ queryKey: paycrestSavedProfileKey(userId) });
        }
      }
      setFeedback(asError(friendlyError(e, t("createFailed"))));
    }
  };

  const submit = async () => {
    if (!ready) {
      setFeedback(asError(t("createFailed")));
      return;
    }
    await createOrder();
  };

  const changeDetails = () => {
    setFeedback(null);
    setEditingDetails(true);
    update({ step: 2 });
  };

  const removeSaved = async () => {
    setFeedback(null);
    try {
      await deleteProfile.mutateAsync();
      setEditingDetails(true);
      update({ step: 2 });
    } catch (e) {
      setFeedback(asError(friendlyError(e, t("savedProfileDeleteFailed"))));
    }
  };

  // The deposit instructions stay on screen for the life of the order. The
  // first response carries them; later polls may not, so keep the first.
  const deposit = draft.order?.deposit?.kind === "fiat" ? draft.order.deposit : null;
  if (live && deposit) {
    const progress = paycrestProgress(live.status, "onramp");
    return (
      <DepositInstructions
        deposit={deposit}
        progress={progress}
        statusError={status.isError}
        usdc={live.amount}
        feedback={feedback}
        retrying={create.isPending}
        onRetry={createOrder}
        onDismiss={onBack}
        onFinish={() => {
          refetchPortfolio();
          update({ order: null, step: 1 });
          onBack();
        }}
      />
    );
  }

  const goBack = () => update({ step: currentStep === 1 ? 1 : ((currentStep - 1) as DepositStep) });
  const continueStep = () => update({ step: (currentStep + 1) as DepositStep });
  const canContinue =
    currentStep === 1
      ? amountUnits > 0n
      : usingSaved
        ? Boolean(savedProfile)
        : currentStep === 2
          ? Boolean(draft.account)
          : currentStep === 3
            ? adult
            : idValid;
  const finalStep = currentStep === totalSteps;
  const savedBankName = savedProfile
    ? (savedInstitutions.data?.find((i) => i.code === savedProfile.institution)?.name ??
      savedProfile.institution)
    : "";

  return (
    <div className="pb-2">
      <SheetNav
        title={t("depositTitle")}
        subtitle="Add money from your bank account."
        onBack={currentStep === 1 ? onBack : goBack}
      />
      <div
        className="mb-6 flex items-center gap-2"
        aria-label={`Step ${currentStep} of ${totalSteps}`}
      >
        {Array.from({ length: totalSteps }, (_, i) => i + 1).map((step) => (
          <span
            key={step}
            className="h-1.5 flex-1 rounded-full transition-colors"
            style={{ backgroundColor: step <= currentStep ? STEP_ACCENT : "rgba(255,255,255,.14)" }}
          />
        ))}
        <span className="ml-1 text-[12px] font-medium text-white/55">
          {currentStep} of {totalSteps}
        </span>
      </div>

      {currentStep === 1 ? (
        <Step
          title="How much do you want to add?"
          body="Enter the total amount you will pay from your bank account. Fees are included."
        >
          <div className="rounded-2xl border border-white/15 bg-[#1b1b1b] px-5 pt-4 pb-5">
            <div className="mb-3 text-[13.5px] font-medium text-white/50">Amount (NGN)</div>
            <input
              inputMode="decimal"
              value={draft.amountInput}
              aria-label="Amount (NGN)"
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
      ) : usingSaved ? (
        <Step title={t("savedProfileTitle")} body={t("savedProfileBody")}>
          <div className="rounded-2xl border border-white/12 bg-[#1b1b1b] p-4">
            <dl className="flex flex-col gap-3">
              <div>
                <dt className="text-[12px] text-white/45">{t("savedProfileBank")}</dt>
                <dd className="mt-0.5 text-[14px] font-medium text-white">{savedBankName}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-white/45">{t("savedProfileAccount")}</dt>
                <dd className="tnum mt-0.5 text-[14px] font-medium text-white">
                  {savedProfile!.accountName} · {savedProfile!.accountIdentifierMasked}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-white/45">{t("savedProfileId")}</dt>
                <dd className="tnum mt-0.5 text-[14px] font-medium text-white">
                  {savedProfile!.idType === "nationalID" ? "NIN" : "BVN"}{" "}
                  {savedProfile!.idNumberMasked}
                </dd>
              </div>
            </dl>
          </div>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={changeDetails}
              disabled={create.isPending || deleteProfile.isPending}
              className="flex h-11 w-full cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 font-sans text-[14px] font-semibold text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("savedProfileChange")}
            </button>
            <button
              type="button"
              onClick={removeSaved}
              disabled={create.isPending || deleteProfile.isPending}
              className="flex h-11 w-full cursor-pointer items-center justify-center rounded-full border border-white/10 bg-transparent font-sans text-[13.5px] font-medium text-white/65 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deleteProfile.isPending ? t("savedProfileDeleting") : t("savedProfileDelete")}
            </button>
          </div>
        </Step>
      ) : currentStep === 2 ? (
        <Step
          title="Your bank account"
          body="Use an account that belongs to you so your payment can be matched safely."
        >
          <div className="rounded-2xl border border-white/12 bg-[#1b1b1b] p-4">
            <div className="mb-3 text-[13px] font-medium text-white/70">Your bank account</div>
            <PaycrestAccountField
              currency={FIAT}
              initialAccount={draft.account}
              onChange={handleAccountChange}
              disabled={create.isPending}
            />
            <p className="mt-4 text-[12.5px] leading-[1.5] text-white/60">
              Pay from this account. It must be in your own name, and refunds come back here.
            </p>
          </div>
        </Step>
      ) : currentStep === 3 ? (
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
          title="Your BVN or NIN"
          body="Choose one and enter the number linked to your identity."
        >
          <div className="flex flex-col gap-3">
            <div className="flex gap-2" role="radiogroup" aria-label="ID type">
              {(["BVN", "nationalID"] as const).map((type) => (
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
                  {type === "BVN" ? "BVN" : "NIN"}
                </button>
              ))}
            </div>
            <label className={BOX}>
              <input
                inputMode="numeric"
                autoComplete="off"
                value={draft.idNumber}
                disabled={create.isPending}
                onChange={(e) =>
                  update({ idNumber: e.target.value.replace(/\D/g, "").slice(0, ID_DIGITS) })
                }
                placeholder={draft.idType === "BVN" ? "11-digit BVN" : "11-digit NIN"}
                aria-label={draft.idType === "BVN" ? "11-digit BVN" : "11-digit NIN"}
                className={`tnum ${INPUT}`}
              />
            </label>
          </div>
        </Step>
      )}

      <FormFeedback feedback={feedback} />
      <button
        onClick={finalStep ? submit : continueStep}
        disabled={!canContinue || (finalStep && (!ready || create.isPending))}
        className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-black font-sans text-[15px] font-semibold text-[#FEE067] ring-1 ring-[#FEE067]/35 hover:bg-black/80 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {create.isPending ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-[#FEE067]" />
            Getting payment details…
          </>
        ) : finalStep ? (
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
  progress,
  statusError,
  usdc,
  feedback,
  retrying,
  onRetry,
  onDismiss,
  onFinish,
}: {
  deposit: PaycrestFiatDeposit;
  progress: ReturnType<typeof paycrestProgress>;
  statusError: boolean;
  usdc: string;
  feedback: Feedback | null;
  retrying: boolean;
  onRetry: () => void;
  onDismiss: () => void;
  onFinish: () => void;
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
    const canRetry = progress === "expired" || progress === "failed";
    return (
      <div className="px-1 py-2 text-center">
        <span className="bg-accent/14 text-accent inline-grid h-[56px] w-[56px] place-items-center rounded-full">
          <CheckIcon size={26} />
        </span>
        <div className="ws-display mt-4 text-[21px]">{title}</div>
        <p className="mx-auto mt-2 max-w-[34ch] text-[13.5px] leading-[1.55] text-white/60">
          {body}
        </p>
        {canRetry ? (
          <>
            <FormFeedback feedback={feedback} />
            <button
              onClick={onRetry}
              disabled={retrying}
              className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-white font-sans text-[15px] font-semibold text-[#181818] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {retrying ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-black/20 border-t-black" />
                  {t("newDetailsPending")}
                </>
              ) : (
                t("newDetails")
              )}
            </button>
            <button
              onClick={onFinish}
              className="mt-3 flex h-12 w-full cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 font-sans text-[15px] font-semibold text-white hover:bg-white/10"
            >
              {t("finish")}
            </button>
          </>
        ) : (
          <button
            onClick={onFinish}
            className="mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-white font-sans text-[15px] font-semibold text-[#181818] hover:opacity-90"
          >
            {t("finish")}
          </button>
        )}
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
          display={naira(deposit.amountToTransfer)}
        />
        <CopyRow label={t("payAccountNumber")} value={deposit.accountIdentifier} />
        <CopyRow label={t("payBank")} value={deposit.institution} />
        <CopyRow label={t("payAccountName")} value={deposit.accountName} />
      </div>
      <p className="mt-3 text-[12.5px] leading-[1.55] text-white/55">
        {t("payExactNote", { usdc: groupDecimal(usdc) })}
      </p>
      <p className="mt-2 text-[12.5px] leading-[1.55] text-white/55">{t("payOwnAccountNote")}</p>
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
