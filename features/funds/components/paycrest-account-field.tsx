"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, SearchIcon } from "@/components/ui/icons";
import { friendlyError } from "@/lib/errors";
import { usePaycrestInstitutions, useVerifyPaycrestAccount } from "@/hooks/use-paycrest";
import type { PaycrestInstitution } from "@/lib/paycrest/types";

export interface ResolvedAccount {
  institution: string;
  institutionName: string;
  accountIdentifier: string;
  accountName: string;
  institutionType?: string;
}

const BOX =
  "focus-within:border-accent/45 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#1b1b1b] px-4 py-3.5 transition-colors";
const INPUT =
  "w-full bg-transparent font-sans text-[14px] text-white outline-none placeholder:text-white/40";

// Bank + account number, verified against Paycrest as soon as the number is
// complete. Reports a fully resolved account (or null) to the parent. When the
// corridor confirms the account without a name, the user types it.
export function PaycrestAccountField({
  currency,
  onChange,
  disabled,
  initialAccount,
}: {
  currency: string;
  onChange: (account: ResolvedAccount | null) => void;
  disabled?: boolean;
  initialAccount?: ResolvedAccount | null;
}) {
  const t = useTranslations("paycrest");
  const institutions = usePaycrestInstitutions(currency);
  const verify = useVerifyPaycrestAccount();
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(false);
  const [bank, setBank] = useState<PaycrestInstitution | null>(() =>
    initialAccount
      ? {
          code: initialAccount.institution,
          name: initialAccount.institutionName,
          type: initialAccount.institutionType ?? "bank",
        }
      : null
  );
  const [account, setAccount] = useState(initialAccount?.accountIdentifier ?? "");
  const [manualName, setManualName] = useState(initialAccount?.accountName ?? "");
  const [restored, setRestored] = useState(Boolean(initialAccount));

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [...(institutions.data ?? [])].sort((a, b) => {
      if (a.type === b.type) return 0;
      return a.type === "mobile_money" ? -1 : 1;
    });
    return (q ? list.filter((i) => i.name.toLowerCase().includes(q)) : list).slice(0, 50);
  }, [query, institutions.data]);

  const isNgn = currency === "NGN";
  const minVerifyLength = isNgn ? 10 : 4;

  const verified =
    restored || (verify.isSuccess && verify.variables?.accountIdentifier === account);
  const resolvedName = restored
    ? (initialAccount?.accountName ?? "")
    : verified
      ? (verify.data?.accountName ?? manualName.trim())
      : "";
  const needsManualName = verified && !restored && verify.data?.accountName === null;

  const bankCode = bank?.code ?? null;
  const bankName = bank?.name ?? "";
  const bankType = bank?.type ?? undefined;
  useEffect(() => {
    onChange(
      bankCode && verified && resolvedName.length >= 2
        ? {
            institution: bankCode,
            institutionName: bankName,
            accountIdentifier: account,
            accountName: resolvedName,
            institutionType: bankType,
          }
        : null
    );
    // Callers pass a state setter, which is stable, so this runs only when the
    // account itself changes.
  }, [onChange, bankCode, bankName, bankType, account, verified, resolvedName]);

  // Verify automatically once the identifier looks complete. NGN bank numbers
  // are a fixed 10 digits and verify at once; other corridors have mixed bank
  // accounts, mobile numbers and till/paybill references, so wait for a short
  // pause instead of guessing an exact length. A failed verification does not
  // loop because verify.variables remembers the attempted pair.
  useEffect(() => {
    if (!bank || !account || restored) return;
    if (
      verify.variables?.institution === bank.code &&
      verify.variables?.accountIdentifier === account
    )
      return;
    if (verify.isPending || account.length < minVerifyLength) return;
    if (isNgn && account.length !== 10) return;
    const run = () => verify.mutate({ institution: bank.code, accountIdentifier: account });
    if (isNgn) {
      run();
      return;
    }
    const timer = setTimeout(run, 600);
    return () => clearTimeout(timer);
  }, [bank, account, isNgn, minVerifyLength, restored, verify]);

  const pick = (next: PaycrestInstitution) => {
    setRestored(false);
    setBank(next);
    setPicking(false);
    setQuery("");
    setAccount("");
    setManualName("");
    verify.reset();
  };

  const onAccount = (raw: string) => {
    const next = isNgn
      ? raw.replace(/\D/g, "").slice(0, 10)
      : raw.replace(/[^0-9A-Za-z+_-]/g, "").slice(0, 32);
    setRestored(false);
    setAccount(next);
    setManualName("");
    verify.reset();
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setPicking((open) => !open)}
        className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/15 bg-[#1b1b1b] px-4 py-3.5 text-left font-sans text-[14px] text-white transition-colors hover:bg-white/6 disabled:opacity-60"
      >
        <span className={bank ? "text-white" : "text-white/40"}>
          {bank?.name ?? t("selectBank")}
        </span>
        <span className="text-accent text-[12.5px] font-medium">{bank ? t("change") : ""}</span>
      </button>

      {picking ? (
        <div className="rounded-2xl border border-white/15 bg-[#151515] p-2">
          <label className={BOX}>
            <SearchIcon size={16} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchBank")}
              className={INPUT}
            />
          </label>
          {institutions.isPending ? (
            <div className="mt-2 flex flex-col gap-2" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-xl bg-white/5" />
              ))}
            </div>
          ) : institutions.isError ? (
            <div className="px-3 py-4 text-center">
              <p className="text-[13px] text-white/55">{t("banksFailed")}</p>
              <button
                type="button"
                onClick={() => institutions.refetch()}
                className="mt-2 cursor-pointer rounded-[12px] border border-white/15 bg-white/8 px-4 py-2 text-[13px] font-medium text-white hover:bg-white/12"
              >
                {t("retry")}
              </button>
            </div>
          ) : (
            <ul className="mt-2 max-h-[240px] overflow-y-auto">
              {results.map((i) => (
                <li key={i.code}>
                  <button
                    type="button"
                    onClick={() => pick(i)}
                    className="w-full cursor-pointer rounded-xl px-3 py-2.5 text-left text-[13.5px] text-white/85 hover:bg-white/6"
                  >
                    {i.name}
                  </button>
                </li>
              ))}
              {results.length === 0 ? (
                <li className="px-3 py-4 text-center text-[13px] text-white/45">
                  {t("noBankMatch")}
                </li>
              ) : null}
            </ul>
          )}
        </div>
      ) : null}

      <div>
        <div className={BOX}>
          <input
            inputMode={isNgn ? "numeric" : bank?.type === "mobile_money" ? "tel" : "text"}
            value={account}
            disabled={disabled || !bank}
            onChange={(e) => onAccount(e.target.value)}
            placeholder={bank?.type === "mobile_money" ? "Mobile money number" : t("accountNumber")}
            aria-label={bank?.type === "mobile_money" ? "Mobile money number" : t("accountNumber")}
            className={`tnum ${INPUT}`}
          />
          {verify.isPending ? (
            <span
              role="status"
              aria-label={t("verifying")}
              className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-white/20 border-t-white/70"
            />
          ) : verified ? (
            <CheckIcon size={16} className="text-accent shrink-0" />
          ) : null}
        </div>
        {verified &&
        (verify.data?.accountName ?? (restored ? initialAccount?.accountName : null)) ? (
          <div className="mt-1.5 text-[13px] font-medium text-white">
            {verify.data?.accountName ?? initialAccount?.accountName}
          </div>
        ) : verify.isError ? (
          <p className="text-down mt-1.5 text-[12.5px]">
            {friendlyError(verify.error, t("verifyFailed"))}
          </p>
        ) : null}
      </div>

      {needsManualName ? (
        <label className={BOX}>
          <input
            value={manualName}
            disabled={disabled}
            onChange={(e) => setManualName(e.target.value)}
            placeholder={t("accountName")}
            aria-label={t("accountName")}
            className={INPUT}
          />
        </label>
      ) : null}
    </div>
  );
}
