# ADR 0001 — One repository, `main` only

**Status** Accepted

## Context

One owner, one project, early stage. Branch isolation costs time and adds a merge step
for a single developer. The project must still support pull requests and CI later.

## Decision

- One repository.
- `main` is the only long-lived branch.
- No feature, develop or release branches.
- Small, complete, documented commits directly on `main`.
- CI (added in Stage 1) runs on every push to `main`.
- If pull requests are introduced later, they branch from `main` and merge back to `main`.

## Consequences

- The safety net is small changes plus checks, not branches.
- A broken commit is visible immediately on `main`.
- Nothing in the structure blocks a later move to a branch-based flow.
- Secrets stay out of the repository, because there is no separate environment branch.
