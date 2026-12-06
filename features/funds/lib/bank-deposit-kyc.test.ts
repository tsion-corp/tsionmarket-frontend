// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  clearBankDepositKycDraft,
  loadBankDepositKycDraft,
  saveBankDepositKycDraft,
  type BankDepositKycDraft,
} from "@/features/funds/lib/bank-deposit-kyc";

const draft: BankDepositKycDraft = {
  amountNgn: "50000",
  bankAccountName: "Ada Ark",
  bankAccountNumber: "0123456789",
  bankCode: "bank-1",
  dateOfBirth: "1990-01-02",
  documentType: "NIN",
  documentNumber: "12345678901",
};

describe("bank deposit KYC draft", () => {
  beforeEach(() => localStorage.clear());

  it("persists and restores a wallet-scoped draft", () => {
    saveBankDepositKycDraft("0xABC", draft);
    expect(loadBankDepositKycDraft("0xabc")).toEqual(draft);
    expect(loadBankDepositKycDraft("0xOTHER")).toBeNull();
  });

  it("clears only the selected wallet draft", () => {
    saveBankDepositKycDraft("0xABC", draft);
    saveBankDepositKycDraft("0xOTHER", { ...draft, amountNgn: "10000" });
    clearBankDepositKycDraft("0xabc");
    expect(loadBankDepositKycDraft("0xabc")).toBeNull();
    expect(loadBankDepositKycDraft("0xother")?.amountNgn).toBe("10000");
  });
});
