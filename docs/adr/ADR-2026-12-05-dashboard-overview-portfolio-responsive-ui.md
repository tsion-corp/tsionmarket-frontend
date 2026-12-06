# ADR: Separate Overview and Portfolio and Make the Dashboard Chrome Responsive

- Status: Approved for implementation
- Date: 2026-12-05
- Scope: Authenticated dashboard shell, Overview route, Portfolio route, and portfolio summary cards

## Context

The authenticated app currently treats `/portfolio` as the account home and redirects `/dashboard` to it. The shared `DashboardShell` mounts a fixed desktop sidebar at 248px and a mobile drawer. The portfolio feature renders the balance card, Kash card, holdings UI, and related actions in one view. This makes the first screen visually heavy and gives users no distinct place for product discovery versus account management.

## Decision

- `/dashboard` becomes Overview and no longer redirects to `/portfolio`.
- `/portfolio` remains the dedicated account destination for balance, holdings, and transaction activity.
- The nav model gains an explicit `overview` section. Overview owns discovery/service entry points; Portfolio owns account content.
- The desktop sidebar gains a persisted collapsed icon-rail state, with accessible labels and a keyboard-operable toggle. Mobile remains a temporary drawer.
- Main content and fixed-position controls derive their desktop offset from the current rail width.
- Balance and Kash cards use compact responsive layouts with no fixed artboard-height dependency. They preserve loading, error, hidden, and action states, and stack without overflow on narrow screens.
- Existing hooks, typed data contracts, session checks, and modal callbacks remain in place. No new backend endpoint is planned.
- New copy is added to `en`, `de`, `es`, `fr`, and `pt`.

## Component relationship

```text
AppShell
└── DashboardShell
    ├── Sidebar
    │   ├── expanded desktop rail
    │   ├── collapsed desktop icon rail
    │   └── mobile drawer
    └── route content
        ├── /dashboard → OverviewPage → discovery/service entry points
        └── /portfolio → PortfolioPage
            ├── compact BalanceCard
            ├── compact KashCard
            └── holdings / transactions
```

## Alternatives considered

- Keeping `/dashboard` as an alias for Portfolio preserves the current confusion, so it is rejected.
- CSS-only collapse does not persist the preference and cannot reliably update the content gutter, so it is rejected.
- Duplicating the portfolio implementation would duplicate money-related logic, so composition over existing feature components is preferred.
- Hiding Kash would remove a product capability, so it is retained as a compact summary.

## Consequences

Navigation and active-section tests must be updated, redirects and deep links must be audited, and responsive/localized card behavior needs coverage. The change improves task separation and desktop workspace control without changing money data sources or transaction behavior.

## Approval

Approved by the human maintainer on 2026-12-05.
