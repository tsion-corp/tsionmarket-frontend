# ADR for Dummies: A Clearer Dashboard and Smaller Account Cards

- Status: Approved for implementation
- Date: 2026-12-05

## The decision

We will make two pages with two clear jobs:

- **Overview (`/dashboard`)**: the home page for discovering markets, games, and other parts of the product.
- **Portfolio (`/portfolio`)**: the personal money page for balance, holdings, and transaction activity.

On desktop, the sidebar can be expanded with words or collapsed to icons. It will remember the user's choice. Phones will keep using the slide-out menu.

The Balance and Kash cards will be shorter and denser. They will still show the important numbers, loading/error states, and actions, but they will not use most of the first screen for a few controls.

## What stays the same?

- Existing balance, Kash, deposit, withdrawal, and transaction data sources.
- Existing security/session checks and wallet actions.
- Existing product-area routes and mobile drawer behavior.

## Why this approach?

It gives each screen one clear purpose and lets people choose how much navigation space they need. Reusing the current feature logic reduces the risk of changing money behavior while improving the layout around it.

## Approval

Approved by the human maintainer on 2026-12-05.
