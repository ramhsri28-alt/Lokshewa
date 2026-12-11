# tests

**State** `unit/` exists and passes in Stage 1. `integration/` and `end-to-end/` are empty.

| Folder | Holds | Runs against |
|---|---|---|
| `unit/` | Pure logic, schemas, services, route guard, migration files, component render | No network, no database |
| `integration/` | API route plus database plus one service boundary | A real Supabase project (not available yet) |
| `end-to-end/` | Full user journeys | A running app |

## Stage 1 unit tests

| File | Covers |
|---|---|
| `unit/config/env.test.ts` | Public and server env validation, secret isolation |
| `unit/config/registration.test.ts` | The three registration modes |
| `unit/schemas/auth.test.ts` | Email, password, sign-up and sign-in contracts |
| `unit/schemas/preferences.test.ts` | Language and IANA time zone validation |
| `unit/authentication/safe-redirect.test.ts` | Open redirect attempts |
| `unit/authentication/errors.test.ts` | Auth and database error mapping, no vendor text |
| `unit/authentication/session.test.ts` | Verified claims, expired session, thrown errors |
| `unit/database/supabase-clients.test.ts` | Client config and per-request creation |
| `unit/database/migrations.test.ts` | File names, RLS statements, policies, `search_path` |
| `unit/web/route-guard.test.ts` | Protected and guest-only redirects |
| `unit/web/render.test.tsx` | Basic component rendering and the honest empty state |

Run them:

```bash
npm run test
```

## What is not covered

- A live Supabase call: sign-up, sign-in, reset, profile and preferences. No project or
  credential exists yet.
- Google OAuth end to end.
- The proxy in a real browser session.
- RLS enforcement against a real database. The migration tests only read the SQL.

## Rules

1. No live network in a test. Use a fake adapter or a recorded fixture.
2. Inject a clock. Never depend on the real time.
3. Name a test after the rule it protects: `scoring: negative marking subtracts one third`.
4. A bug fix gets a test that fails before the fix.
5. Test behaviour, not private function names.
6. A test that needs a real document uses a small fixture, not a copyrighted book.
7. Do not weaken an assertion to make a check pass.

## What each stage must test

The roadmap lists the required tests per stage. A stage is not complete without them.

CI runs the same commands as the local checks, so "passing" has one definition.
