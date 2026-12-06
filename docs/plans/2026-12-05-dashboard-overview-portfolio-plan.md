# Dashboard Overview and Portfolio UI Plan

- ADRs: `ADR-2026-12-05-dashboard-overview-portfolio-responsive-ui.md` and its companion
- Base branch: `origin/dev`
- Feature branch: `feat/dashboard-overview`

## Implementation sequence

1. Add the `overview` section, route mapping, labels, icons, translations, and active-section tests.
2. Change `/dashboard` from a redirect into the existing discovery-oriented dashboard composition. Keep `/portfolio` as the account route.
3. Add a shell-level desktop rail preference hook and wire Sidebar, DashboardShell, TabBar, and main-content offsets to the expanded/collapsed state. Keep the mobile drawer behavior unchanged.
4. Add failing component tests for the rail toggle, persisted state, Overview/Portfolio routing, and compact card layout states.
5. Refactor the portfolio summary composition so Balance and Kash use compact responsive card variants while preserving existing callbacks and data states.
6. Add or update all five locale catalogs for new labels and accessibility text.
7. Add a release note with `scenario-impact` metadata.
8. Run focused tests after each slice, then run `./scripts/preflight.sh`.

## Boundaries

- Shell state lives in `components/layout` or a generic hook, not in a portfolio feature.
- Route composition owns cross-feature composition. Features do not import sibling features.
- Existing portfolio data hooks and modal callbacks remain the source of truth.
- No monetary arithmetic or API transport changes are part of this work.

## Verification

- Unit/component tests cover expanded and collapsed rail behavior, keyboard/accessibility labels, storage fallback, route active states, and responsive card state rendering.
- Run `pnpm format`, `pnpm lint`, typecheck through the repository scripts, Vitest, production build, and the required `./scripts/preflight.sh`.
- Manually inspect desktop expanded/collapsed states, phone drawer behavior, Overview, Portfolio, and long localized labels at narrow widths.
