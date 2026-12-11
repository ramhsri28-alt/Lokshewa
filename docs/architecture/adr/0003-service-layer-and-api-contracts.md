# ADR 0003 — Service layer and API contracts, thin UI

**Status** Accepted

## Context

The first UI is temporary. The final UI/UX will be designed later, possibly in another
tool. The backend and the examination logic must survive that change, and a mobile app
may follow.

## Decision

- The UI talks to the backend only through documented API endpoints.
- Request and response shapes live in `shared/schemas` and are used by both sides.
- All external access sits behind `services/*`.
- Domain rules live in `modules/*` and are callable without a browser.
- No business logic in a component.

## Consequences

- A UI redesign touches `apps/web` only.
- Every new endpoint costs a schema and a documentation entry. This is the price of a
  stable contract and it is accepted.
- The temporary UI can be plain. Visual polish is deferred by design.
- A mobile client later reuses the same endpoints.
