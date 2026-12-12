# Security

**State** Stage 1 implements session handling, secrets policy, the first RLS policies and
basic headers. Storage, OMR images and AI keys arrive in later stages.

## What is implemented now

| Control | Where | Notes |
|---|---|---|
| Session read from verified claims | `services/authentication/session.ts` | Uses `auth.getClaims()`. Never `getSession()` on the server |
| Page protection | `apps/web/proxy.ts` + `apps/web/lib/route-guard.ts` | `/dashboard` and `/settings` redirect to `/login` when signed out |
| Per-page guard | `apps/web/lib/auth/require-user.ts` | A page does not rely on the proxy alone |
| API guard | Each route under `apps/web/app/api/v1/` | Returns `401` JSON, never a redirect |
| User id from the session | Repositories receive `user.id` from the verified session | A form value is never trusted as an identity |
| Row-level security | `supabase/migrations/*` | `select`/`update` limited to `auth.uid()`, `anon` revoked |
| Examination reference data | Migration 3 | Read-only for signed-in users. No write policy: there is no admin role |
| Attempt ownership | `services/database/attempts-repository.ts` + RLS | Queries filter on `user_id`; another user's attempt is reported as not found |
| Attempt immutability | Migration 3 triggers | A submitted attempt and its answers cannot change |
| Input validation | `shared/schemas/*` | Same schema on the form and on the server |
| Safe errors | `services/authentication/errors.ts`, `services/database/errors.ts` | No vendor text, no email echo, no key material |
| Safe redirects | `services/authentication/safe-redirect.ts` | Blocks `//host`, schemes and control characters |
| Environment validation | `services/config/env.ts` | Names the variable, never prints the value |
| Security headers | `apps/web/next.config.ts` | CSP, `X-Frame-Options: DENY`, `nosniff`, referrer policy, permissions policy |
| Cookies | `@supabase/ssr` defaults | HttpOnly, `SameSite=Lax`, secure on https |
| No admin client | Nothing uses a service-role key | No code path can bypass RLS |

## Known gaps at this stage

1. The CSP allows `'unsafe-inline'` for scripts because Next.js injects inline bootstrap
   code. A nonce-based policy is a Stage 10 task.
2. There is no rate limit in the app. Supabase Auth applies its own limits on email and
   password attempts.
3. No account deletion UI. Delete the user in the Supabase dashboard; the cascade removes
   the profile and preferences.
4. No email address change UI.
5. No audit log.
6. Sign-up can be open if `REGISTRATION_MODE=open`. The default is `closed`.
   See [../setup/registration-policy.md](../setup/registration-policy.md).

## Rules

1. Secrets live in environment variables only. Never in code, a commit, a test fixture,
   a markdown file or a chat message.
2. `.env` files are git-ignored. `.env.example` lists variable **names** with no values.
3. Supabase service-role keys are used on the server only. They never reach the browser.
   Stage 1 does not use one at all.
4. Row-level security is on for every table that holds user data, before a feature uses it.
5. Every API route checks the session. No route is public unless it is declared public.
6. Authorization is checked on the server. A hidden button is not access control.
7. Uploaded files: check type and size on the server, use private buckets, use signed URLs.
8. Uploaded content is untrusted. Extract text safely, never execute it.
9. AI prompts never include secrets, and never include another user's content.
10. Personal data is minimal: study content and progress. No national ID or payment data.
11. A user can delete their data, files included.
12. Logs never contain a key, a full prompt with personal content, or a full file body.

## Data classification

| Class | Examples | Handling |
|---|---|---|
| Secret | API keys, service role key | Environment only, server only |
| Personal | Email, display name, preferences, notes, attempts | Row-level security, private bucket, deletable |
| Public | Syllabus citations, official rule values | May be shown, must cite the source |

## Stage coverage

| Stage | Security work |
|---|---|
| 1 | Session handling, secrets policy, first RLS policies, route guards, headers |
| 1 (examination foundation) | Reference data is read-only; attempts and answers are owner-only and frozen after submission |
| 3 | Private storage, upload validation |
| 5 | OMR image handling and retention |
| 6 | Key isolation, prompt boundary, per-user AI memory |
| 9 | Job authentication, no public job trigger |
| 10 | Nonce-based CSP, full RLS and access review, restore drill, known-limits list |
