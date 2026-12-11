# services/config

**State** Implemented in Stage 1.

## Responsibility

Read and validate configuration. One place decides whether the app is configured, and
what the account-registration policy is.

## Files

| File | Exports |
|---|---|
| `env.ts` | `parsePublicEnv`, `getPublicEnv`, `parseServerEnv`, `getServerEnv`, `ConfigError` |
| `registration.ts` | `evaluateRegistration` — pure decision |

## Rules

- Validation runs when a value is needed, not at import time. A production build without
  credentials still succeeds; the page that needs a value shows a clear notice.
- Two schemas: public (browser-safe) and server (never sent to the browser).
- An error names the variable. It never prints the value.
- The server schema rejects `REGISTRATION_MODE=invite` without a code, rather than
  quietly allowing open sign-up.
- `evaluateRegistration` is pure, so the policy is testable without a server.

## Environment variables

| Name | Visibility | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Publishable key, protected by RLS |
| `NEXT_PUBLIC_APP_URL` | Public | Base URL for email links |
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | Public | Shows the Google button |
| `REGISTRATION_MODE` | Server only | `closed`, `invite`, `open` |
| `SIGNUP_INVITE_CODE` | Server only | Required for `invite` |

Names and setup steps: `.env.example` and `docs/setup/local-development.md`.
