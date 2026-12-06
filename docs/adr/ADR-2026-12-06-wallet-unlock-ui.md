# ADR: Wallet Unlock Prompt and Transaction Security Copy

- Status: Approved
- Date: 2026-12-06
- Scope: Wallet security prompt, unlock modal, and transaction signing surfaces

## Context

The planned self-custody wallet stores encrypted signing material on the user's device. The current wording, “Your new wallet is locked. Unlock it”, is easy to read as a frozen wallet or inaccessible funds. Users need a clear, reversible way to open the wallet unlock flow before signing, while still being able to dismiss the prompt.

## Decision

- Render the wallet-locked notice as an interactive compact surface rather than an error state.
- Clicking the notice opens a modal with a clear explanation, an **Unlock wallet** primary action, and a **Close** secondary action.
- The primary action delegates to the wallet provider's supported unlock flow; the frontend must not handle or persist private keys, passphrases, or recovery secrets.
- Closing the modal does not sign, submit, or mutate a transaction.
- Transaction signing surfaces use this copy: “Your keys are encrypted securely on this device. Unlock your wallet to approve transactions.”
- The locked notice is shown only when the wallet provider reports a locked signing state. Loading, missing-wallet, rejected-unlock, and provider-error states remain distinct.
- The interaction must be keyboard accessible, dismissible with Escape where supported by the modal primitive, localized in `en`, `de`, `es`, `fr`, and `pt`, and responsive on mobile.

## Component relationship

```text
Transaction surface
└── WalletSecurityNotice (locked)
    └── WalletUnlockModal
        ├── explanation copy
        ├── Unlock wallet → provider unlock flow
        └── Close → dismiss only
```

## Consequences

Users understand that the signing key is protected locally, not that their funds are frozen. Transaction flows gain one consistent unlock entry point. The provider remains responsible for key handling and authentication. Implementation requires a provider adapter because the current frontend still uses Privy while the monorepo's encrypted-wallet service is a separate, in-development flow.

## Approval gate

Approved by the human maintainer on 2026-12-06.
