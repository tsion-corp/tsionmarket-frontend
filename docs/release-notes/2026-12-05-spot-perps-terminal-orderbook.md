# Spot and Perps terminal refresh

- scenario-impact: updated

## Changes

- Added a shared order-book presentation with asks, bids, spread, cumulative
  depth, accessible labels, and responsive sizing.
- Added exact decimal-string normalization for order-book prices and sizes.
- Wired Perps to the typed `ark/order-book/:symbol` gateway path with live
  polling and explicit loading/error states.
- Added the Spot order-book surface with a truthful unavailable state until the
  Spot backend exposes depth data.
- Kept existing chart, order-entry, authentication, font, color, and execution
  boundaries intact.

## Verification

- 36 focused Spot/Perps/order-book tests passed.
- Typecheck passed.
- Changed trade files lint cleanly.
