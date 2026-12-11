# services/database

**State** Implemented in Stage 1 for `profiles` and `user_preferences`.

## Responsibility

The only place that talks to Postgres through Supabase: client creation, repository
functions and error mapping.

## Files

| File | Exports |
|---|---|
| `supabase-clients.ts` | `createBrowserSupabaseClient`, `createServerSupabaseClientWithCookies`, `toRuntimeConfig`, `CookieAdapter` |
| `profiles-repository.ts` | `getProfile`, `updateProfileDisplayName`, `getPreferences`, `updatePreferences` |
| `errors.ts` | `mapDatabaseError` — Postgrest code to `ApiError` |

## Client rules

- The browser client uses the publishable key only. One instance per tab.
- The server client takes a cookie adapter as a parameter, so this layer needs no
  framework import. `apps/web/lib/supabase/server.ts` supplies the Next.js adapter.
- One server client per request. Never a module-level singleton on the server: cookies
  belong to one request.
- No service-role key exists in Stage 1. Nothing here can bypass row-level security.

## Repository rules

- A repository reads and writes. It decides nothing.
- Row shapes stay here: snake_case columns never reach a component.
- A vendor error is mapped with `mapDatabaseError`. It never reaches the browser.
- A function is named after the data it returns.
- The caller passes a user id that came from the verified session.

## Must not do

- Contain study rules.
- Leak a `PostgrestError` to the UI.
- Be imported by a React component.
- Log a full row that holds personal content.

## Rules

- Migrations belong to `supabase/migrations`, not here.
- Tests use a fake client. No test touches a real database.
