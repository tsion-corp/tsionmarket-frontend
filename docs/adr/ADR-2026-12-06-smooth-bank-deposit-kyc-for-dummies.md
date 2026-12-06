# ADR for Dummies: smoother KYC when adding money by bank

- Status: Proposed — awaiting explicit human approval
- Date: 2026-12-06

## What is changing?

When someone adds money by bank transfer for the first time, we will guide
them through four small steps instead of dropping them into a rough form:

1. How much they want to add.
2. Which bank account they will pay from.
3. Their date of birth.
4. Their BVN or NIN.

The screen will clearly show progress, let them go back, and remember what
they entered if the page refreshes. The primary color will be `#FEE067` with
black buttons.

## What happens for returning users?

Someone who has already completed KYC skips these questions and goes straight
to their payment details. The amount they entered remains available after KYC
so they do not have to start again.

## What will users see?

The bank-account step keeps this exact reassurance:

> Pay from this account. It must be in your own name, and refunds come back
> here.

The date-of-birth step will explain why the information is needed without
mentioning an internal payments provider. Identity information will be masked
from analytics and cleared from the temporary draft once KYC succeeds or the
user cancels.

## Why this decision?

It makes the first deposit feel like one guided task, keeps returning users
fast, and prevents users from losing their progress when a refresh happens.
