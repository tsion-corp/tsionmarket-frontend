export interface BankDepositKycDraft {
  [key: string]: string;
  amountNgn: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankCode: string;
  dateOfBirth: string;
  documentType: "NIN" | "BVN";
  documentNumber: string;
}

const KEY = "wsws.bank-deposit-kyc.v1";

function read(): Record<string, BankDepositKycDraft> {
  if (typeof window === "undefined") return {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, BankDepositKycDraft>;
  } catch {
    return {};
  }
}

function validDraft(value: unknown): value is BankDepositKycDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Record<string, unknown>;
  return (
    typeof draft.amountNgn === "string" &&
    typeof draft.bankAccountName === "string" &&
    typeof draft.bankAccountNumber === "string" &&
    typeof draft.bankCode === "string" &&
    typeof draft.dateOfBirth === "string" &&
    (draft.documentType === "NIN" || draft.documentType === "BVN") &&
    typeof draft.documentNumber === "string"
  );
}

export function loadBankDepositKycDraft(wallet: string): BankDepositKycDraft | null {
  if (!wallet) return null;
  const draft = read()[wallet.toLowerCase()];
  return validDraft(draft) ? draft : null;
}

export function saveBankDepositKycDraft(wallet: string, draft: BankDepositKycDraft): void {
  if (typeof window === "undefined" || !wallet) return;
  try {
    const store = read();
    store[wallet.toLowerCase()] = draft;
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // The flow remains usable if storage is unavailable; refresh continuity is best effort.
  }
}

export function clearBankDepositKycDraft(wallet: string): void {
  if (typeof window === "undefined" || !wallet) return;
  try {
    const store = read();
    delete store[wallet.toLowerCase()];
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
