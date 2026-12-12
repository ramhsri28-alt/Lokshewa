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

PDF intelligence and notes are implemented: a private upload, page-by-page text extraction,
scanned-page detection with an honest OCR limit, chunked processing with retry, chapters,
editable notes with page references, and optional syllabus mapping. No official syllabus is
collected and no AI provider is used.

## Status

| Area | Status |
|---|---|
| Repository structure | Defined |
| Documentation | Current |
| Development workflow | Defined |
| Application code | Auth, profile, preferences, examination foundation, documents, chapters, notes |
| Database schema | Eighteen tables in four migrations (written, not applied) |
| Supabase project | Not created. No credentials in this repository |
| Storage bucket | Defined in migration 4. Not created, because no project exists |
| OCR | Interface with a disabled default. No working production engine |
| Google OAuth | Code complete, credentials not configured |
| Tests and CI | Unit and service tests pass, lint/typecheck/build pass, `ci.yml` added |
| Deployment | Not configured |

Stage detail: [ROADMAP.md](ROADMAP.md).

## What exists today

- `/` entry page.
- `/login`, `/signup`, `/reset-password`, `/reset-password/new`.
- `/auth/callback` for OAuth and email links.
- `/dashboard`, `/settings`, `/examination`, `/documents`, `/documents/:id` and `/notes`,
  available only to a signed-in user.
- `/api/v1/auth/session`, `/api/v1/profile`, `/api/v1/preferences`.
- `/api/v1/examination` and the attempt endpoints under `/api/v1/examination/attempts`.
- `/api/v1/documents` (upload, list, process, pages, chapters, sections, file, delete) and
  `/api/v1/notes` (create, edit, review, revision, mapping).
- Profile and preference rows created by database triggers, protected by row-level
  security.

## What does not exist yet

No syllabus content, no questions, no MCQ practice, no exam simulation, no OMR, no AI
assistant, no current affairs, no progress data and no notifications. No OCR engine runs in
production, so scanned pages stay flagged. No AI generation is configured. Paper II and
Paper III stay empty. The interface says so instead of showing fake numbers, fake notes or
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
- `unpdf` (pdf.js) for per-page PDF text extraction.
- Vitest 5 for unit tests.
- ESLint 10 with `eslint-config-next`.

Planned, not installed: AI provider adapters, an OCR engine, a real job queue, native mobile.

## Branch policy

`main` is the only branch. No feature branches, no develop branch, no release branch. Work
lands as small commits on `main` after the checks pass. See
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md).

There is no GitHub remote yet. Work is committed locally only.
