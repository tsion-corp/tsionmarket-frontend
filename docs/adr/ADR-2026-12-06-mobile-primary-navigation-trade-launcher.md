# ADR: Mobile Primary Navigation and Trade Launcher

- Status: Proposed
- Date: 2026-12-06
- Scope: Mobile bottom navigation, trade launcher, and mobile sidebar entry

## Context

The current mobile bottom bar exposes legacy destinations that are not the
product's most important first-level actions. Users need a predictable path to
Overview and Portfolio, a prominent Trade action, Arkade, and the rest of the
product through a Menu drawer.

## Decision

Replace the mobile bottom-bar destinations with this fixed order:

```text
┌──────────┬────────────┬────────────────┬──────────┬──────────┐
│ Overview │ Portfolio  │  Trade (large) │ Arkade   │ Menu     │
└──────────┴────────────┴────────────────┴──────────┴──────────┘
                                  │
                                  ▼
                   ┌────────────────────────────┐
                   │ Trade                       │
                   │ Spot                        │
                   │ Leverage trading            │
                   │ Real assets                 │
                   │ Memecoins                   │
                   └────────────────────────────┘
```

- Overview navigates to `/dashboard`.
- Portfolio navigates to `/portfolio`.
- Trade is an action, not a route. It opens an accessible modal/bottom-sheet
  launcher with Spot, Leverage trading, Real assets, and Memecoins.
- Arkade navigates to the existing casino route.
- Menu opens the existing left sidebar drawer. The drawer remains the source
  of truth for the full navigation list, account controls, and secondary
  destinations.
- The bar remains mobile-only. Desktop sidebar behavior is unchanged.
- Existing font, color tokens, icons where appropriate, and motion/reduced
  motion behavior are preserved.

## Interaction and accessibility

- The Trade button is visually larger but remains a normal keyboard-focusable
  button with an explicit `aria-expanded` and `aria-controls` relationship.
- The launcher closes on selection, backdrop click, Escape, and its close
  button. Selecting a destination navigates through the existing app navigator
  so authentication and return-path behavior remain consistent.
- Menu has an explicit `aria-label` and opens the same sidebar used by the
  existing mobile topbar control.
- The sheet uses a focus-safe modal surface and does not rely on color alone to
  communicate the selected or active destination.

## Consequences

Positive:

- The five mobile actions match the product's top-level mental model.
- Trading choices are grouped under one clear entry point instead of making
  Spot, Perps, Real assets, and Memecoins compete for five narrow seats.
- The existing full sidebar remains available without adding another list of
  routes to maintain.

Costs and risks:

- Curved-tab tests and route wiring need to change from the legacy five-seat
  model.
- The launcher needs complete translations in all supported locales.
- A modal/bottom sheet adds another focus and escape lifecycle to test.

## Verification plan

- Red-green tests for the five destinations, launcher options, menu callback,
  active states, and close behavior.
- Keyboard and reduced-motion checks for the launcher and menu.
- Focused mobile layout tests plus the existing navigation/sidebar suite.
- Full formatting, lint, typecheck, Vitest, and build preflight.
