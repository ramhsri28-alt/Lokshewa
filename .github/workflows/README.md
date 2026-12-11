# .github/workflows

**State** Empty on purpose. No automation is created at this stage.

This folder exists so the first workflow has an agreed place and an agreed shape.

## Planned workflows

| File | Stage | Runs |
|---|---|---|
| `ci.yml` | 1 | On push to `main`: install, typecheck, lint, unit tests |
| `db-check.yml` | 3 | Apply migrations on a throwaway database |
| `deploy.yml` | 10 | Build, migrate, deploy, smoke check |

## Rules for these files

1. Triggers: `push` to `main` only, unless a stage says otherwise.
2. No deploy before Stage 10 review.
3. Secrets come from repository secrets. Never inline a value.
4. A failing check blocks the change.
5. No paid runner, no paid action.
6. The commands here match the local checks exactly.

Do not add a workflow "to be ready". Add it when the stage needs it.
