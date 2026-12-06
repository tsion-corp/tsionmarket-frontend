# Spot and Perps Terminal Refresh Plan

## Scope

Refresh `/spot` and `/perps` while preserving the existing WSWS font, color
tokens, authentication boundary, and execution hooks.

## Work sequence

1. Inspect the existing market, chart, and order-entry data contracts.
2. Add red tests for normalized order-book sorting, spread, cumulative depth,
   and empty/error states.
3. Implement a shared order-book model and presentational component using
   decimal strings and explicit loading/error/empty states.
4. Add the book to the existing Spot and Perps compositions without changing
   order execution behavior.
5. Refine terminal headers, chart framing, spacing, and responsive stacking.
6. Add component wiring tests for both routes and keyboard-accessible controls.
7. Run focused tests, typecheck, lint, formatting, and repository preflight.
8. Record release notes and leave the feature branch ready for review.

## Data boundary

The order book will consume normalized data from existing gateway/API adapters.
If a real Spot depth source is unavailable, Spot will show an explicit
unavailable state until the backend contract exists. No synthetic liquidity will
be displayed.

## Component boundary

- `features/trade/lib/order-book.ts`: pure normalization and calculations.
- `features/trade/components/order-book.tsx`: shared accessible renderer.
- Existing Spot and Perps composition components: venue-specific wiring and
  responsive placement.
- Existing ticket/action hooks: unchanged execution boundary.
