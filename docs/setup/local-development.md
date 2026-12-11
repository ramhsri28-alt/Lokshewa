# Local Development Setup

Stage 1 code lives in `apps/web`. Everything runs from the repository root.

## 1. Requirements

| Tool | Version | Why |
|---|---|---|
| Node.js | 20.19 or newer (22 LTS recommended) | Next.js 16 and ESLint 10 need it |
| npm | 10 or newer | The committed lockfile is `package-lock.json` |
| A Supabase project | Free plan | Database and authentication |

No other service is needed. No paid plan is used.

## 2. Install

```bash
npm ci        # from the lockfile, exact versions
```

`npm ci` runs at the repository root. `apps/web` is an npm workspace, so one install
covers the app and the shared code it imports from the repository root.

## 3. Environment variables

1. Copy the template:
   ```bash
   cp .env.example apps/web/.env.local
   ```
2. Fill in the two Supabase values. See [supabase-setup.md](supabase-setup.md).
3. Restart `npm run dev` after any change to `.env.local`.

`apps/web/.env.local` is git-ignored. Never commit it.

| Name | Public? | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes, sent to the browser | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes, sent to the browser | Publishable (anon) key. Protected by RLS |
| `NEXT_PUBLIC_APP_URL` | Yes | Base URL used in email links. Default `http://localhost:3000` |
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | Yes | Shows the Google button. `true` only after OAuth works |
| `REGISTRATION_MODE` | No, server only | `closed` (default), `invite`, `open` |
| `SIGNUP_INVITE_CODE` | No, server only | Required when `REGISTRATION_MODE=invite` |

The app validates these names with Zod (`services/config/env.ts`). A missing value gives
a clear message that names the variable. No value is ever included in an error message or
a log line.

## 4. Run

```bash
npm run dev     # http://localhost:3000
```

The app starts even before Supabase is configured. Pages that need Supabase show a
configuration notice instead of failing silently.

## 5. Checks

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npm run check   # all four, in order
```

These are the same commands CI runs (`.github/workflows/ci.yml`).

## 6. What works without a database

| Works | Needs Supabase |
|---|---|
| Home page, layout, security headers | Sign-up, sign-in, sign-out |
| Lint, typecheck, unit tests, build | Password reset |
| Route guard unit tests | Dashboard and settings data |
| Migration file checks | Profile and preference storage |

The unit tests use no network and no credentials. They do not prove the Supabase calls
work; only a real project can.

## 7. Common problems

| Symptom | Cause | Fix |
|---|---|---|
| "Supabase is not configured" | Missing or invalid env value | Fill `apps/web/.env.local`, restart |
| Sign-up says accounts are off | `REGISTRATION_MODE` defaults to `closed` | See [registration-policy.md](registration-policy.md) |
| Google button is disabled | `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` is not `true` | See [google-oauth.md](google-oauth.md) |
| Email link opens a 404 | Redirect URL not allowed in Supabase | Add `http://localhost:3000/auth/callback` |
| Signed in, then signed out on refresh | Proxy not running | Keep `apps/web/proxy.ts` next to `app/` |
