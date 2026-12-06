# ADR for Dummies: Making Wallet Unlocking Clear

- Status: Approved
- Date: 2026-12-06

## The problem

“Your new wallet is locked. Unlock it” can sound like the user's money is frozen or that something went wrong. What is actually protected is the wallet's signing key on the user's device.

## What we will do

We will make the message a friendly clickable prompt. Clicking it opens a small modal with:

- **Unlock wallet** — opens the wallet provider's unlock step.
- **Close** — closes the modal without doing anything.

When a user is about to approve a transaction, we will explain it plainly:

> Your keys are encrypted securely on this device. Unlock your wallet to approve transactions.

## What this protects

The app will never read or store the user's private keys, passphrase, or recovery secret. The wallet provider handles the actual unlock step.

## Approval gate

Approved by the human maintainer on 2026-12-06.
