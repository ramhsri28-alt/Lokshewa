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

The question bank and MCQ practice are implemented: write single-answer questions with optional
sources, versions and review; practise by topic with immediate feedback, take a subject test with
an optional timer, or run a full simulation only when an approved configuration exists. Generated
questions are closed until an AI provider is configured, and the answer key never reaches the
browser before submission.

Digital and printed OMR are implemented and were verified against the real dedicated Supabase
project through the API: start, answer, submit, printed PDF generation, synthetic-scan upload,
detection, manual correction and evaluation (including idempotent re-evaluation and cross-user
denial). The AI Study Companion backend and `/ai` page are implemented; chat, conversations,
memories, the open-attempt answer-key guard and the shared database rate limiter were verified
live with the explicit local mock provider. A live AI provider, signed-in browser sessions at
mobile/desktop sizes, and physical camera/printer checks remain pending. Details, including the
five defects found and fixed in the verification round, are in
[docs/verification/stage4-stage5-operational.md](docs/verification/stage4-stage5-operational.md).

Current Affairs is implemented: verified RSS/Atom collection with
deduplication and deterministic categories, an owner-only source manager at
`/dashboard/sources`, manual refresh (no scheduler yet), the signed-in
`/current-affairs` stream, and optional AI enrichment through the existing
gateway that works fully with no provider configured.

Follow-ups are also implemented: a stale-news banner, source health levels
with response time and entry counts, a "check all sources" action that writes
no articles, a disabled watch list of feeds that failed verification, five
more verified Nepal feeds, per-user read-later bookmarks, story grouping, a
7-day and 30-day review digest, an archive action for old articles that keeps
their links, a small AI batch action with a summary counter, and a recorded
owner row instead of the "earliest account" rule. Scheduled collection is
prepared as a module and a safety rule set, but no timer runs: a worker needs
its own credential decision first. Details in
[docs/current-affairs/](docs/current-affairs/README.md) and
[docs/verification/current-affairs-followups.md](docs/verification/current-affairs-followups.md).

## Status

| Area | Status |
|---|---|
| Repository structure | Defined |
| Documentation | Current |
| Development workflow | Defined |
| Application code | Auth, profile, preferences, examination foundation, documents, chapters, notes, question bank, practice, digital + printed OMR, AI study companion, current affairs collection + source management |
| Database schema | Forty-three tables in **eleven applied** migrations on the dedicated project (`tgbmlffathagthldwzrq`); RLS on all tables, owner-only writes for news sources, per-user bookmarks |
| Supabase project | Created and connected; migrations 1–11 applied. Browser values are project secrets, never committed |
| Storage bucket | Private `documents` bucket (migration 4, applied); owner-scoped paths, signed URLs after ownership checks. No external provider selected or approved — see the verification record |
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
- `/api/v1/questions` (bank, editor, status, duplicates, generation) and `/api/v1/practice`
  (start, save, check, submit, result).
- `/api/v1/examination/attempts` including digital start/answers/submit/results and printed
  `pdf`, `upload`, `corrections`, `evaluate`, `results` endpoints; the printed workspace at
  `/practice/:attemptId/printed` (file/camera capture, review, correction, evaluate).
- `/api/v1/ai` (status, chat, conversations, conversation summary, memories, question drafts)
  and the signed-in `/ai` study companion page.
- `/questions`, `/questions/new`, `/questions/:id`, `/questions/review`, `/practice`,
  `/practice/:attemptId` and `/practice/:attemptId/result`.
- Profile and preference rows created by database triggers, protected by row-level
  security.

## What does not exist yet

No syllabus content, no progress analytics and no
notifications, and no scheduled background job. Digital and printed OMR and the AI Study Companion exist (see the status
table) and were verified against the real project through the API, but a live AI
provider is not configured (no `AI_*` secret — a non-production run uses the
labelled mock only), signed-in browser verification at 375px/1280px is still
pending, and physical camera/printer behaviour is unverified. AI generation needs
a provider.
No OCR engine runs in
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

Planned, not installed: an OCR engine, a real job queue, native mobile. (AI provider
adapters are implemented; a live provider needs `AI_*` secrets — see the
verification record.)

## Branch policy

`main` is the only branch. No feature branches, no develop branch, no release branch. Work
lands as small commits on `main` after the checks pass. See
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md).

The GitHub remote is `github.com/ramhsri28-alt/Lokshewa` on `main`. Work lands as
small commits on `main` after the checks pass. See
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md).
