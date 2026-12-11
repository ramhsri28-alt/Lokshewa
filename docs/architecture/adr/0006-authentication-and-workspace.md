# ADR 0006 — Authentication, cookies and the workspace root

- **Status** Accepted
- **Date** 2026-12-11
- **Stage** 1

## Context

Stage 1 needs a running Next.js app with Supabase authentication, per-user data and a
replaceable UI. Three choices shaped the implementation:

1. How the server learns who the user is.
2. How the app and the repository-root code (`shared/`, `services/`) share dependencies.
3. Which account-registration policy is safe by default.

## Decisions

### 1. Identity comes from verified claims

Server code calls `supabase.auth.getClaims()`. `auth.getSession()` is never used on the
server: it reads the cookie without checking the signature.

Consequences:

- A forged cookie cannot render another user's page.
- The proxy (`apps/web/proxy.ts`) refreshes the token and enforces page protection.
- Each page also guards itself (`apps/web/lib/auth/require-user.ts`), so protection does
  not depend on the proxy alone.
- API routes answer `401` JSON instead of redirecting.

### 2. One npm workspace at the repository root

`apps/web` imports `shared/` and `services/` from the root. A root `package.json` with
`workspaces: ["apps/web"]` gives one dependency tree and one `package-lock.json`.

Consequences:

- Imports resolve in the app, in tests and in CI without path hacks in `node_modules`.
- The root package holds no application code, only scripts that delegate to the app.
- Adding `modules/` later needs no new package, because it is TypeScript imported the same
  way.
- Next.js is told the real root (`outputFileTracingRoot`, `turbopack.root`) so the build
  and the file tracer see files outside `apps/web`.

Alternative rejected: a package per folder. It adds build steps and version drift for a
single-developer project.

### 3. Registration is closed by default

`REGISTRATION_MODE` defaults to `closed`. With no environment value at all, the sign-up
action refuses. Modes: `closed`, `invite` (needs `SIGNUP_INVITE_CODE`), `open`.

Consequences:

- A deployment that forgets its configuration cannot expose public sign-up.
- The owner creates the first account in the Supabase dashboard.
  See `docs/setup/registration-policy.md`.
- The decision is pure (`services/config/registration.ts`) and unit tested.

## Alternatives rejected

| Option | Why not |
|---|---|
| `auth.getUser()` on every page | Extra network call per request. `getClaims()` verifies locally with asymmetric keys |
| A custom session cookie or JWT | The project must not build its own authentication |
| Route protection only in components | Ugly flash, and no protection for a directly requested page |
| Open registration by default | The app is personal. A public sign-up is an accident waiting to happen |
| A separate package per layer | Build complexity with no benefit at this size |

## Consequences to watch

- The proxy runs on every matched request, including API routes. Keep it cheap.
- The CSP allows `'unsafe-inline'` scripts for now; a nonce-based policy is Stage 10 work.
- Google OAuth stays disabled until credentials exist. The button is visible but inert and
  says why.
- A free Supabase project pauses after inactivity. The first request after a pause is slow.

## Related

- [ADR 0003](0003-service-layer-and-api-contracts.md) — service layer and API contracts
- [ADR 0005](0005-database-migrations-forward-only.md) — forward-only migrations
- [../../setup/local-development.md](../../setup/local-development.md)
- [../layers.md](../layers.md)
