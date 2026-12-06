# ADR: Smooth bank-deposit KYC flow

- Status: Proposed — awaiting explicit human approval
- Date: 2026-12-06
- Scope: Add-money → Bank transfer

## Context

The bank-transfer funding screen currently asks for an amount and can request
payment details without first presenting a clear KYC journey. A first-time
user needs a predictable, compact flow that explains progress, supports going
back, survives refreshes, and only requests the identity details needed to
continue.

The backend still requires the existing authenticated Pouch KYC submission
contract. The UI must therefore map the four-step experience onto the existing
KYC session/token and submit APIs without exposing sensitive values to
analytics or session replay.

## Decision

Gate bank funding on reusable approved KYC. If the local KYC session is not
active and approved, open a four-step onboarding flow:

1. Amount — enter the Naira amount.
2. Your bank account — show and preserve the explanation: “Pay from this
   account. It must be in your own name, and refunds come back here.”
3. Date of birth — collect DOB with user-facing copy that does not mention the
   payments provider.
4. BVN / NIN — collect the required identity number and submit KYC.

The stepper always shows `1 of 4` through `4 of 4`, with Back available on
every step after the first. The amount, bank-account data, DOB, document type,
and document value are persisted in a versioned, wallet-scoped local-storage
draft. Sensitive fields remain masked from analytics/session replay and are
cleared after successful KYC or explicit cancellation.

After approval, the user returns to the payment-details state with the amount
preserved. The existing “Get payment details” action then creates or reuses
the payment account. Existing approved KYC sessions bypass the four-step
flow.

Visual treatment uses the existing sheet typography and spacing, with
`#FEE067` as the KYC accent and black primary buttons. Error, loading, pending,
and retry states remain explicit.

## Component flow

```text
BankTransferScreen
  ├─ load wallet-scoped KYC session + draft
  ├─ approved session ───────────────► Amount/payment details
  └─ missing/unapproved session ────► BankDepositKycFlow
                                      1 Amount
                                      2 Your bank account
                                      3 DOB
                                      4 BVN/NIN
                                           │
                                           ▼
                                  existing KYC initiate/verify/submit
                                           │ approved
                                           ▼
                                  payment details / Get payment details
```

## Trade-offs

- Local storage gives refresh continuity without introducing a new backend
  draft endpoint, but drafts are device-local and must be wallet-scoped.
- The UI is four steps while email verification remains an implementation
  detail of the existing KYC contract; it can be shown within the final
  identity step if the backend requires it.
- The flow avoids provider-specific wording while retaining the legal and
  operational requirements of the existing KYC service.

## Verification

- Add red-green tests for the gate, draft persistence, refresh restoration,
  back navigation, four step labels, and approved-session bypass.
- Run focused funds tests, TypeScript, lint, formatting, and repository
  preflight.
