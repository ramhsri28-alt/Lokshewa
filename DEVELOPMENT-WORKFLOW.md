# Development Workflow

This is the controlled workflow for all future work on Loksewa Desk.

## 1. Branch policy

- `main` is the **only** long-lived branch.
- No feature branches, no develop branch, no release branches.
- Work happens directly on `main`, one small and complete change at a time.
- Each change is one commit with a clear message, or a small group of related commits.
- Do not push half-finished work. `main` must always describe the documented state.

### Why no feature branches

This is a personal, single-developer project. Branch overhead costs more than it gives
here. The safety net is small changes plus the checks in section 4, not branch isolation.

### How to keep `main` safe without branches

1. Keep each change small enough to review in a few minutes.
2. Run the checks before each commit (section 4).
3. Update the documentation in the same commit as the change it describes.
4. Never commit secrets. Never commit generated build output.

### If pull requests are added later

The structure already supports them: one branch per change, `main` as the base, no
required deployments. This document must then be updated in the same commit.

## 2. Commit message style

```
<area>: <short instruction>

<why this change exists>
```

Approved areas: `arch`, `docs`, `web`, `paper-1`, `paper-2`, `paper-3`, `question-bank`,
`mcq`, `omr`, `notes`, `affairs`, `ai`, `progress`, `notify`, `db`, `ci`, `security`.

Example: `paper-1: add syllabus topic nodes`

## 3. Stage gate

Work only on the current roadmap stage. A stage is closed only when its completion
criteria in [ROADMAP.md](ROADMAP.md) are met.

A folder existing is **not** completion. `modules/papers/paper-1/mcq-practice/` exists
from day one and is still empty until Stage 4.

## 4. Checks before every commit

Run the smallest check that covers the change:

| Change | Check |
|---|---|
| Documentation or Markdown | Links resolve, facts match the tree |
| Types or schemas | Typecheck |
| Module logic | Typecheck plus the unit tests for that module |
| API route | Typecheck plus the integration test for that route |
| Migration | Apply on a local database from scratch |
| UI only | Build plus a manual look at the page |

The checks are defined per stage in the roadmap. When CI arrives, it runs the same
commands as the local checks, so there is no second definition of "passing".

## 5. Documentation rule

Every change updates the document that describes it:

- New folder: its `README.md` states the responsibility and the current state.
- New endpoint: its schema in `shared/schemas` and its entry in `docs/api`.
- New migration: a note in `docs/database`.
- New decision: a short ADR in `docs/architecture/adr`.
- Stage progress: the checklist in `ROADMAP.md`.

## 6. Definition of done

A change is done when all of these are true:

1. The behaviour works and the checks pass.
2. No rule from [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md) is broken.
3. No business logic sits in a component.
4. Types and schemas are shared, not copied.
5. Documentation is updated.
6. No secrets, no paid service, no invented official data.

## 7. Adding a module

1. Create the folder under `modules/` (or `modules/papers/paper-1/`).
2. Add `README.md` with: purpose, inputs, outputs, what it must not do.
3. Add the shared types in `shared/types` and schemas in `shared/schemas`.
4. If it needs the outside world, define a service interface in `services/`.
5. Write unit tests in `tests/unit/<module>`.
6. Register it in `PROJECT-ARCHITECTURE.md` and in the roadmap stage.

## 8. Adding an AI provider

1. Add one adapter file in `services/ai/providers/`.
2. Implement the existing provider interface. Do not change the interface for one provider.
3. Document its free-tier limits in `docs/deployment/free-tier.md`.
4. Add a test with a fake response. Never call a live provider in a test.

## 9. Future GitHub Actions plan

Not created yet. When Stage 1 starts, add:

- `ci.yml`: install, typecheck, lint, unit tests on every push to `main`.
- `db-check.yml` (later): apply migrations on a throwaway database.
- A deploy workflow only after Stage 10 review.

Rules for that future CI:

- Secrets come from GitHub repository secrets, never from files.
- A failing check blocks the change.
- Do not deploy from a stage that is not complete.
- No workflow may require a paid runner.

## 10. Working with coding agents

Give the agent the stage number and the folder. Ask for a small change. Check the diff
against the rules in `CONTRIBUTING.md` before you accept it. An agent must not invent
syllabus content, create a schema, or add a service.
