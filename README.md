# Loksewa Desk

A personal study platform for the Nepal Public Service Commission (PSC) **Nayab Subba**
examination.

**Stage 1 is implemented in code:** a Next.js app with Supabase email/password and Google
authentication, a protected placeholder dashboard, account settings, the first database
migrations and CI.

The core study and examination foundation is also implemented: the examination, paper,
subject, chapter and topic structure; configuration and syllabus version lifecycles; the
attempt lifecycle; and a read-only examination overview. No syllabus content and no official
examination value is recorded.

## Status

| Area | Status |
|---|---|
| Repository structure | Defined |
| Documentation | Current |
| Development workflow | Defined |
| Application code | Auth, profile, preferences, examination foundation, temporary overview |
| Database schema | Eleven tables in three migrations (written, not applied) |
| Supabase project | Not created. No credentials in this repository |
| Google OAuth | Code complete, credentials not configured |
| Tests and CI | Unit tests pass, lint/typecheck/build pass, `ci.yml` added |
| Deployment | Not configured |

Stage detail: [ROADMAP.md](ROADMAP.md).

## What exists today

- `/` entry page.
- `/login`, `/signup`, `/reset-password`, `/reset-password/new`.
- `/auth/callback` for OAuth and email links.
- `/dashboard`, `/settings` and `/examination`, available only to a signed-in user.
- `/api/v1/auth/session`, `/api/v1/profile`, `/api/v1/preferences`.
- `/api/v1/examination` and the attempt endpoints under `/api/v1/examination/attempts`.
- Profile and preference rows created by database triggers, protected by row-level
  security.

## What does not exist yet

No syllabus content, no questions, no MCQ practice, no exam simulation, no OMR, no notes, no
PDF tools, no OCR, no AI assistant, no current affairs, no progress data, no notifications.
Paper II and Paper III stay empty. The interface says so instead of showing fake numbers or
fake scores.

## Quick start

```bash
npm ci
cp .env.example apps/web/.env.local   # then fill in the Supabase values
npm run dev                          # http://localhost:3000
```

Checks:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

Full guide: [docs/setup/local-development.md](docs/setup/local-development.md).

## Reading order

1. [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md) — the repository tree and layer rules.
2. [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) — stages, branch policy and checks.
3. [REQUIREMENTS.md](REQUIREMENTS.md) — scope, non-goals and open questions.
4. [ROADMAP.md](ROADMAP.md) — Stage 0 to Stage 10 with deliverables and exit criteria.
5. [CONTRIBUTING.md](CONTRIBUTING.md) — how a person or a coding agent adds work safely.
6. [docs/setup/](docs/setup/) — how to run it.
7. [docs/](docs/) — architecture decisions, database, API, security, deployment.

## Technology

Installed and used:

- Next.js 16 (App Router) with TypeScript 5.9 and React 19.
- Tailwind CSS 4 for the temporary interface.
- Supabase Auth and Postgres through `@supabase/ssr`.
- Zod 4 for input and environment validation.
- Vitest 5 for unit tests.
- ESLint 10 with `eslint-config-next`.

Planned, not installed: AI provider adapters, storage, OCR, background jobs, native mobile.

## Branch policy

`main` is the only branch. No feature branches, no develop branch, no release branch. Work
lands as small commits on `main` after the checks pass. See
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md).

There is no GitHub remote yet. Work is committed locally only.
