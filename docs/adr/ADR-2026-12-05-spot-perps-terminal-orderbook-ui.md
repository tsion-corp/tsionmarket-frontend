# ADR: Spot and Perps Trading Terminal Refresh with Live Order Books

- Status: Accepted
- Date: 2026-12-05
- Scope: `/spot`, `/perps`, and shared trading-terminal presentation components

## Context

The current Spot and Perps routes have the right product primitives, but their
composition does not yet read as a focused trading terminal. The chart is the
strongest part of the Perps experience, while the surrounding market context,
order entry hierarchy, depth information, and responsive behavior need to be
more deliberate. Spot currently has no proper depth view, and Perps does not
present a first-class order book beside the chart and ticket.

The redesign must preserve the existing WSWS visual language: the current font
stack, black background, white translucent surfaces, semantic gain/loss colors,
and existing buy/sell action colors. It must not replace live market data with
fixtures or imply liquidity that the upstream does not provide.

## Decision

Build a shared terminal frame for Spot and Perps with venue-specific data
adapters and a shared order-book presentation layer.

The desktop composition will be:

```text
┌───────────────────────────────────────────────────────────────┐
│ market selector | pair | mark/last price | 24h stats          │
├───────────────────────────────┬───────────────────────────────┤
│ price chart                    │ order book                    │
│                               │ asks                           │
│                               │ spread / mid                   │
│                               │ bids                           │
├───────────────────────────────┴───────────────────────────────┤
│ trades / positions / orders / history tabs                    │
└───────────────────────────────┬───────────────────────────────┘
                                │ order ticket / account panel   │
                                └─────────────────────────────────┘
```

The exact desktop split may place the ticket beside the chart and book where
the current route already has a stable entry surface. The important contract is
that chart, book, and ticket remain independently usable and do not collapse
into one oversized card.

### Data and layering

```text
app route
  -> terminal composition
      -> venue hook / API adapter
          -> typed normalized market snapshot
      -> shared chart shell
      -> shared order book
      -> existing order ticket and action hooks
```

- Add typed normalized order-book data with price and size kept as decimal
  strings. No floating-point arithmetic may be used for order sizes, prices,
  notional values, or depth totals.
- Use the existing `/api` proxy boundary and `wsapiService` conventions. The
  UI must not call a venue directly or read a gateway URL.
- Add a live update mechanism only where the upstream contract supports it.
  Otherwise show a clearly labelled stale/loading state rather than inventing
  rows.
- Render asks above bids, sorted by price, with proportional depth bars behind
  each row. Highlight the spread and show a compact mid-price separator.
- Preserve explicit loading, empty, stale, and error states. A missing book is
  not rendered as a zero-liquidity book.

### Responsive behavior

- Desktop keeps chart, book, and ticket visible at usable minimum widths.
- Tablet stacks the order book below the chart and keeps the ticket reachable
  without horizontal scrolling.
- Mobile uses collapsible tabs or disclosures for Chart, Order Book, Trades,
  and Order Entry, with one primary action visible at a time.
- The existing Perps chart remains the chart foundation, with improved height,
  header controls, spacing, and empty/loading treatment rather than a second
  chart implementation.

### Accessibility and interaction

- Market selector, timeframe controls, book grouping, and ticket controls are
  keyboard reachable with visible focus states.
- Order-book rows expose text alternatives for price, size, cumulative depth,
  and side. Color is not the only gain/loss or bid/ask signal.
- Live updates do not steal focus or cause layout jumps. Reduced-motion users
  receive static depth changes.

## Alternatives considered

1. Keep the current cards and only adjust spacing. Rejected because the missing
   information hierarchy and order-book model would remain.
2. Embed a third-party trading terminal. Rejected because it would conflict
   with WSWS authentication, order actions, typography, and data-boundary rules.
3. Draw a simulated order book from ticker data. Rejected because it would
   show false liquidity and would be unsafe for a trading product.
4. Build separate Spot and Perps order-book components. Rejected because the
   display semantics, responsive behavior, and accessibility contract are the
   same even when the venue adapters differ.

## Consequences

Positive:

- Both markets get a recognizably professional terminal hierarchy.
- Spot and Perps share a depth component without sharing venue-specific logic.
- Existing order execution paths remain the source of truth.
- The interface remains responsive without shrinking important controls below
  usable sizes.

Costs and risks:

- A real order book requires an upstream depth endpoint or stream. If one is
  not available for Spot, the UI must expose an honest unavailable state until
  the backend contract exists.
- Live updates add subscription lifecycle and reconnect testing.
- The shared terminal frame touches several existing components and needs
  focused visual verification at desktop, tablet, and mobile widths.

## Verification plan

- Red-green tests for normalized order-book sorting, cumulative depth, spread,
  grouping, and empty/error states.
- Component tests for Spot and Perps wiring, responsive disclosures, and
  keyboard-accessible controls.
- Existing trade action and exact-amount tests remain green.
- Run formatting, lint, typecheck, Vitest, and production build through the
  repository preflight script.
- Manually verify both routes with live data and a disconnected/stale feed.
