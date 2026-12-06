# Mobile Primary Navigation Plan

## Scope

Replace the mobile curved tab destinations with Overview, Portfolio, Trade,
Arkade, and Menu. Add a Trade launcher for Spot, Leverage, Real assets, and
Memecoins, and connect Menu to the existing sidebar drawer.

## Implementation

1. Add red tests for the five bottom-bar actions and Trade launcher choices.
2. Replace legacy CurvedTabBar destinations with the new fixed action model.
3. Add translated launcher copy across all five locale catalogs.
4. Pass localized labels and the Menu callback from DashboardShell.
5. Add the Trade launcher surface using the existing modal primitives.
6. Verify keyboard, Escape/backdrop close, reduced motion, and route wiring.
7. Run focused tests, typecheck, formatting, lint, and preflight.

## Boundaries

- `CurvedTabBar` owns mobile navigation presentation and launcher state.
- `DashboardShell` owns sidebar open state and route navigation.
- Existing sidebar remains the full navigation source of truth.
- Existing `useAppNavigate` remains the only route/section dispatcher.
