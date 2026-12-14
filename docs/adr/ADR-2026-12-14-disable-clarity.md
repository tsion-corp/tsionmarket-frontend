# ADR: Disable Microsoft Clarity in the frontend

- Status: Accepted 2026-12-14
- Deciders: the maintainer
- Related: [ADR-2026-10-22-remove-square-shine-mixpanel-watchtower](./ADR-2026-10-22-remove-square-shine-mixpanel-watchtower.md), which kept Clarity

## Context

Clarity recorded session replays and heatmaps on every route. The frontend is
retiring third-party analytics, so keeping a recording SDK for a feature no one
uses leaves a vendor relationship, a consent surface, masking obligations on
sensitive screens, and a privacy policy claim to maintain. The earlier ADR kept
Clarity because it was browser-only and added no server requests; that is no
longer a reason to keep it.

## Decision

Remove the Clarity integration completely:

- Delete `lib/analytics/clarity.ts`, `components/providers/clarity-identity.tsx`,
  and its test.
- Remove the identity provider from the session shell and delete
  `instrumentation-client.ts`, which existed only to start Clarity.
- Remove the masking attribute from the identity, bank, and Paycrest screens.
  There is no replay left to mask.
- Remove `@microsoft/clarity`, `NEXT_PUBLIC_CLARITY_PROJECT_ID`, and every
  privacy policy claim that named Clarity.
- State in the privacy policy that no third-party analytics or session
  recording runs.

## Consequences

No session replay or heatmap data is recorded. Product diagnosis relies on our
own request and error logs, reports from users, and support conversations.
Reintroducing session recording needs a new ADR, because it changes the privacy
policy and brings back masking requirements on identity and payment screens.
