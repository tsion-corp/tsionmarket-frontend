"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  useKycInitiate,
  useKycStatus,
  useKycSubmit,
  useKycVerify,
} from "@/features/funds/hooks/use-pouch-kyc";
import { KycField } from "@/features/funds/components/kyc/kyc-field";
import { OtpInput } from "@/components/auth/otp-input";
import { ArrowRightIcon, BankIcon, ChevronLeftIcon, ShieldIcon } from "@/components/ui/icons";
import { friendlyError } from "@/lib/errors";
import { MASK_ATTRIBUTE, NO_AUTOCAPTURE_CLASS } from "@/lib/analytics/clarity";
import {
  buildKycDocuments,
  fallbackKycFields,
  isFormSubmittable,
  KYC_COUNTRY_CODE,
  validateKycValue,
  type KycField as KycFieldType,
} from "@/features/funds/lib/kyc";
import {
  clearBankDepositKycDraft,
  loadBankDepositKycDraft,
  saveBankDepositKycDraft,
  type BankDepositKycDraft,
} from "@/features/funds/lib/bank-deposit-kyc";
import { saveKycSession } from "@/features/funds/lib/session";

const INPUT_CLASS =
  "w-full rounded-[14px] border border-[#FEE067]/25 bg-[#FEE067]/8 px-3.5 py-3 font-sans text-[14.5px] text-white outline-none transition-colors placeholder:text-white/35 focus:border-[#FEE067]";
const PRIMARY =
  "mt-5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] bg-[#FEE067] p-3.5 font-sans text-[15px] font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";

type Step = 1 | 2 | 3 | 4;

const EMPTY_DRAFT: BankDepositKycDraft = {
  amountNgn: "",
  bankAccountName: "",
  bankAccountNumber: "",
  bankCode: "",
  dateOfBirth: "",
  documentType: "NIN",
  documentNumber: "",
};

interface BankDepositKycFlowProps {
  walletAddress: string;
  defaultEmail?: string;
  initialAmount?: string;
  onBack: () => void;
  onVerified: (amountNgn: string) => void;
}

export function BankDepositKycFlow({
  walletAddress,
  defaultEmail,
  initialAmount = "",
  onBack,
  onVerified,
}: BankDepositKycFlowProps) {
  const t = useTranslations("bankDepositKyc");
  const draft = useMemo(
    () => loadBankDepositKycDraft(walletAddress) ?? { ...EMPTY_DRAFT, amountNgn: initialAmount },
    [initialAmount, walletAddress]
  );
  const [step, setStep] = useState<Step>(1);
  const [values, setValues] = useState<BankDepositKycDraft>(draft);
  const [email, setEmail] = useState(defaultEmail ?? "");
  const [otp, setOtp] = useState("");
  const [fields, setFields] = useState<KycFieldType[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const initiate = useKycInitiate();
  const verify = useKycVerify();
  const submit = useKycSubmit();
  const status = useKycStatus(token, KYC_COUNTRY_CODE, { enabled: submitted, pollMs: 5000 });
  const effectiveFields = fields.length > 0 ? fields : fallbackKycFields();
  const accountFields = effectiveFields.filter((field) => !isIdentityField(field));
  const identityFields = effectiveFields.filter((field) => isIdentityField(field));
  const formValues = {
    ...values,
    ...Object.fromEntries(
      effectiveFields.filter((field) => field.kind === "email").map((field) => [field.key, email])
    ),
  };
  const amountOk = Number(values.amountNgn) >= 2000;
  const formReady = isFormSubmittable(effectiveFields, formValues);
  const identityReady = identityFields.every(
    (field) => validateKycValue(field, values[fieldKey(field)] ?? "") == null
  );

  useEffect(() => {
    saveBankDepositKycDraft(walletAddress, values);
  }, [values, walletAddress]);

  useEffect(() => {
    if (!email || initiate.data || initiate.isPending) return;
    initiate.mutate(
      { email, countryCode: KYC_COUNTRY_CODE },
      { onSuccess: (result) => setFields(result.fields) }
    );
  }, [email, initiate]);

  useEffect(() => {
    if (status.data?.state !== "approved" || !token) return;
    saveKycSession({
      email,
      countryCode: KYC_COUNTRY_CODE,
      token,
      expiresAt,
      state: "approved",
    });
    clearBankDepositKycDraft(walletAddress);
    onVerified(values.amountNgn);
  }, [email, expiresAt, onVerified, status.data?.state, token, values.amountNgn, walletAddress]);

  const update = (patch: Record<string, string>) =>
    setValues((current) => ({ ...current, ...patch }));

  const next = () => setStep((current) => Math.min(4, current + 1) as Step);
  const back = () => {
    if (step === 1) onBack();
    else setStep((current) => Math.max(1, current - 1) as Step);
  };

  const verifyAndSubmit = async () => {
    setAttempted(true);
    if (!identityReady || !formReady || otp.length !== 6) return;
    try {
      const verified = await verify.mutateAsync({ email, otp });
      setToken(verified.token);
      setExpiresAt(verified.expiresAt);
      const result = await submit.mutateAsync({
        token: verified.token,
        countryCode: KYC_COUNTRY_CODE,
        documents: buildKycDocuments(effectiveFields, formValues),
      });
      setSubmitted(true);
      if (result.state === "approved") {
        saveKycSession({
          email,
          countryCode: KYC_COUNTRY_CODE,
          token: verified.token,
          expiresAt: verified.expiresAt,
          state: "approved",
        });
        clearBankDepositKycDraft(walletAddress);
        onVerified(values.amountNgn);
      }
    } catch {
      // The mutation errors are rendered in the current step.
    }
  };

  return (
    <div className="-mx-1">
      <button
        onClick={back}
        className="mb-3 inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-white/60 hover:text-white"
      >
        <ChevronLeftIcon size={14} /> {t("back")}
      </button>
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-[#FEE067] text-black">
          <ShieldIcon size={22} />
        </span>
        <div>
          <div className="ws-display text-[22px] text-white">{t("title")}</div>
          <div className="text-[12.5px] text-white/55">{t("subtitle")}</div>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-4 gap-1.5" aria-label={t("progressLabel")}>
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className={`h-1 rounded-full ${item <= step ? "bg-[#FEE067]" : "bg-white/12"}`}
          />
        ))}
      </div>
      <div className="mt-2 text-[12px] font-medium text-[#FEE067]">
        {t("step", { current: step })}
      </div>

      {step === 1 ? (
        <StepPanel title={t("amountTitle")} body={t("amountBody")}>
          <label className="block">
            <span className="mb-2 block text-[12px] font-medium tracking-[0.02em] text-white/50 uppercase">
              {t("amountLabel")}
            </span>
            <input
              inputMode="numeric"
              value={values.amountNgn}
              onChange={(event) => update({ amountNgn: event.target.value.replace(/\D/g, "") })}
              placeholder="0"
              className={`${INPUT_CLASS} text-[24px]`}
            />
          </label>
          <p className="mt-2 text-[12px] text-white/50">{t("minimum", { amount: "₦2,000" })}</p>
          <button onClick={next} disabled={!amountOk} className={PRIMARY}>
            {t("continue")} <ArrowRightIcon className="text-black" />
          </button>
        </StepPanel>
      ) : null}

      {step === 2 ? (
        <StepPanel title={t("bankTitle")} body={t("bankBody")}>
          <div className="rounded-[16px] border border-[#FEE067]/25 bg-[#FEE067]/8 p-4">
            <div className="flex items-center gap-3">
              <BankIcon size={22} />
              <span className="font-semibold text-white">{t("bankCardTitle")}</span>
            </div>
            <p className="mt-3 text-[13px] leading-[1.55] text-white/75">{t("bankAccountNote")}</p>
          </div>
          <div className={`mt-4 space-y-3.5 ${NO_AUTOCAPTURE_CLASS}`} {...MASK_ATTRIBUTE}>
            {accountFields.map((field) => (
              <KycField
                key={field.key}
                field={field}
                value={values[fieldKey(field)] ?? ""}
                error={null}
                onChange={(value) => {
                  if (field.kind === "email") setEmail(value);
                  update({ [fieldKey(field)]: value });
                }}
              />
            ))}
          </div>
          <button onClick={next} className={PRIMARY}>
            {t("continue")} <ArrowRightIcon className="text-black" />
          </button>
        </StepPanel>
      ) : null}

      {step === 3 ? (
        <StepPanel title={t("dobTitle")} body={t("dobBody")}>
          <div className={`${NO_AUTOCAPTURE_CLASS}`} {...MASK_ATTRIBUTE}>
            {effectiveFields
              .filter((field) => field.kind === "date")
              .map((field) => (
                <KycField
                  key={field.key}
                  field={field}
                  value={values[fieldKey(field)] ?? ""}
                  error={attempted ? null : null}
                  onChange={(value) => update({ dateOfBirth: value, [fieldKey(field)]: value })}
                />
              ))}
          </div>
          <button onClick={next} disabled={!values.dateOfBirth} className={PRIMARY}>
            {t("continue")} <ArrowRightIcon className="text-black" />
          </button>
        </StepPanel>
      ) : null}

      {step === 4 ? (
        <StepPanel title={t("identityTitle")} body={t("identityBody")}>
          <div className="flex gap-2">
            {(["NIN", "BVN"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => update({ documentType: type })}
                className={`flex-1 rounded-[12px] border p-3 text-sm font-semibold ${values.documentType === type ? "border-[#FEE067] bg-[#FEE067] text-black" : "border-white/12 bg-white/5 text-white/70"}`}
              >
                {type}
              </button>
            ))}
          </div>
          <div className={`mt-3 ${NO_AUTOCAPTURE_CLASS}`} {...MASK_ATTRIBUTE}>
            {identityFields
              .filter((field) => /NIN|BVN/i.test(field.key))
              .map((field) => (
                <KycField
                  key={field.key}
                  field={field}
                  value={values[fieldKey(field)] ?? values.documentNumber}
                  error={attempted && !identityReady ? t("identityError") : null}
                  onChange={(value) => update({ documentNumber: value, [fieldKey(field)]: value })}
                />
              ))}
          </div>
          <label className="mt-4 block">
            <span className="mb-2 block text-[12px] font-medium tracking-[0.02em] text-white/50 uppercase">
              {t("emailLabel")}
            </span>
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              readOnly={Boolean(defaultEmail)}
              className={`${INPUT_CLASS} ${defaultEmail ? "opacity-70" : ""}`}
            />
          </label>
          <OtpInput
            value={otp}
            onChange={setOtp}
            onComplete={setOtp}
            disabled={verify.isPending || submit.isPending}
          />
          <p className="mt-2 text-[12px] text-white/50">{t("otpHint")}</p>
          {initiate.isError || verify.isError || submit.isError ? (
            <p className="mt-3 text-[13px] text-red-300">
              {friendlyError(initiate.error ?? verify.error ?? submit.error, t("submitFailed"))}
            </p>
          ) : null}
          {submitted && status.data?.state !== "approved" ? (
            <p className="mt-3 text-[13px] text-white/65">{t("checking")}</p>
          ) : null}
          <button
            onClick={verifyAndSubmit}
            disabled={verify.isPending || submit.isPending || submitted}
            className={PRIMARY}
          >
            {verify.isPending || submit.isPending ? t("submitting") : t("submit")}
          </button>
        </StepPanel>
      ) : null}
    </div>
  );
}

function StepPanel({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-6">
      <h2 className="ws-display text-[21px] text-white">{title}</h2>
      <p className="mt-1.5 text-[13.5px] leading-[1.5] text-white/60">{body}</p>
      <div className="mt-5">{children}</div>
    </div>
  );
}

function isIdentityField(field: KycFieldType): boolean {
  return field.kind === "date" || /NIN|BVN/i.test(field.key);
}

function fieldKey(field: KycFieldType): string {
  return field.key;
}
