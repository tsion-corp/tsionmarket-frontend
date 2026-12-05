# Smooth bank-deposit KYC implementation plan

## Before implementation

1. Receive explicit approval for both ADRs.

## Build

1. Add failing funds tests for first-time KYC gating, four-step labels,
   back-navigation, wallet-scoped draft persistence, refresh restoration, and
   approved-session bypass.
2. Add a small persistence helper for the versioned wallet-scoped draft.
3. Add a `BankDepositKycFlow` component with the four step states and the
   existing authenticated KYC API integration.
4. Gate `BankTransferScreen` before payment-account creation and carry the
   amount into the post-KYC payment-details state.
5. Preserve the required bank-account copy and apply the `#FEE067` / black
   button treatment.
6. Add all new copy to en, de, es, fr, and pt.

## Verification

- Focused funds tests
- ESLint and TypeScript
- Prettier and `git diff --check`
- `./scripts/preflight.sh`
