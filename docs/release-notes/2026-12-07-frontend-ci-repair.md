---
title: Frontend CI repair for the trading and wallet surfaces
date: 2026-12-07
area: frontend
scenario-impact: updated
---

# Frontend CI is green again

## What changed

The trading UI and wallet-migration work now has a complete English and
localized message catalog, accessible modal semantics, and chart fullscreen
behavior that works for both the shared chart shell and the full perps desk.
The mobile market view keeps its category tabs available while a ticket is
open, so changing markets does not strand the user in a ticket.

The catalog additions cover the activity, Paycrest, RWA, Arkade, campaign,
wallet, and trading surfaces that were causing runtime missing-message errors
and test failures.

## Verification

- Both Vitest shards pass: 3,765 and 3,451 tests, with the repository's three
  existing skipped tests unchanged.
- Typecheck, Prettier, and ESLint pass; ESLint reports existing warnings only.
- Chess asset verification and the production webpack build pass.
