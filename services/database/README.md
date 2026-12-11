# services/database

**State** Empty. Planned for Stage 1.

## Responsibility

The only place that talks to Postgres through Supabase: client creation, repository
functions, and transaction boundaries.

## Planned surface

- `createServerClient()` — server-side client with the user's session.
- `createServiceClient()` — server-only, for background jobs. Never sent to the browser.
- Repository functions per table group, returning domain types from `shared/types`.
- A query result type that carries an error instead of throwing a vendor error.

## Must not do

- Contain study rules. A repository reads and writes; a module decides.
- Leak a Supabase `PostgrestError` to the UI. Map it to a normalised error kind.
- Be imported by a React component.
- Log a full row that holds personal content.

## Rules

- Migrations belong to `supabase/migrations`, not here.
- A repository function is small and named after the data it returns.
- Tests use a local database or a fake repository. No test touches production.
