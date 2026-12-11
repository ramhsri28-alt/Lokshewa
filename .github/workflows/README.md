# .github/workflows

**State** Stage 1: `ci.yml` exists. No deployment workflow and no migration workflow.

## Files

| File | Stage | Runs |
|---|---|---|
| `ci.yml` | 1 | On push to `main` and manual dispatch: install, lint, typecheck, unit tests, build |
| `db-check.yml` | 3 | Planned: apply migrations on a throwaway database |
| `deploy.yml` | 10 | Planned: build, migrate, deploy, smoke check |

## What `ci.yml` does

Two jobs:

1. **Checks** — `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test`,
   `npm run build`. The build gets placeholder public values only, so it needs no
   credentials and never contacts Supabase.
2. **Migrations** — installs dependencies and runs the migration unit tests, which check
   file names, RLS statements, policy names and `search_path` on security-definer
   functions. It does not connect to a database.

No secret is used today. When one is needed, it goes in GitHub repository secrets.

## Rules for new workflow files

1. Triggers: `push` to `main` only, unless a stage says otherwise.
2. No deploy before Stage 10 review.
3. Secrets come from repository secrets. Never inline a value.
4. A failing check blocks the change.
5. No paid runner, no paid action.
6. The commands here match the local checks exactly.

Do not add a workflow "to be ready". Add it when the stage needs it.
