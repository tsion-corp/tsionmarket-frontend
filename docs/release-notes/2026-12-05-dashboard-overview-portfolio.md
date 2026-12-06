# Dashboard Overview and Portfolio UI

- scenario-impact: updated
- branch: `feat/dashboard-overview`

## Summary

- Added a distinct Overview route at `/dashboard` and kept `/portfolio` focused on account balances and holdings.
- Added a persisted desktop sidebar collapse control with icon-only navigation.
- Reduced desktop Balance and Kash card density and exposed a Portfolio transaction entry point.
- Added localized labels for the new navigation and sidebar controls across all five supported locales.
- Added an in-context sign-in modal for unauthenticated Portfolio visitors.
- Documented the explicit local gateway environment variables needed to avoid the production API fallback.

## Scenarios

- Desktop users can collapse and expand the sidebar without losing the active section.
- Mobile users continue to use the existing slide-out drawer.
- Overview opens discovery content without the full portfolio card stack.
- Portfolio opens balance, holdings, and the transaction route.
- Cards stack and wrap at narrower widths without requiring a fixed artboard height.
