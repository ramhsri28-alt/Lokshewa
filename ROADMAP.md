# Roadmap

Ten stages, in order. A stage opens only when the previous stage meets its completion
criteria. **A folder existing is not completion.**

Status now: **Stage 1, product steps 2–5 (PDF intelligence, question bank, OMR and the AI
Study Companion) are implemented and operationally verified against the dedicated Supabase
project through the API — but not yet accepted.** The code, nine migrations, tests and CI
exist. Sign-in, uploads, the practice/OMR/AI flows and the shared rate limiter have been
run against the real project with temporary accounts (deleted afterwards). Still pending:
a live AI provider (no `AI_*` secret configured), signed-in browser verification at
375px/1280px (the Freebuff preview cannot complete sign-in), physical camera/printer
checks, an external storage provider (not approved), and owner acceptance. See
[docs/verification/stage4-stage5-operational.md](docs/verification/stage4-stage5-operational.md).

Legend: `[ ]` not started · `[~]` in progress · `[x]` complete

---

## Approved product-development order

The owner's order is authoritative. This file does not reorder it.

| Product step | Capability | Where it is described below |
|---|---|---|
| 1 | Core study and examination foundation | Foundation stage, below |
| 2 | PDF intelligence and notes | Stage 3 |
| 3 | Question bank and MCQ practice | Stage 4 |
| 4 | OMR examination | Stage 5 |
| 5 | AI Study Companion | Stage 6 |
| 6 | Current affairs | Stage 7 |
| 7 | Progress tracking and intelligent revision | Stage 8 |
| 8 | Background agent and notifications | Stage 9 |

Product step 1 builds the reusable structure. It does **not** collect or activate the
official syllabus, and it does not create questions. Those remain later work.

---

## Foundation stage — Core study and examination foundation

- [x] Examination, paper, subject, chapter, topic and syllabus version structure
- [x] Three papers represented, Paper II and Paper III reserved and empty
- [x] Versioned examination configuration with required and optional values
- [x] Verification and approval lifecycle; active needs approved and complete
- [x] Syllabus version history with source, active flag and successor link
- [x] Attempt lifecycle with owner-only access and immutable submitted attempts
- [x] Scoring function that takes the marking rule as input
- [x] Migration 3: nine tables, RLS, immutability triggers, structure rows only
- [x] Read-only overview at `/examination` and examination and attempt API routes
- [x] Unit tests for every rule, the service and the migration file
- [x] Documentation: domain model, configuration, versioning, attempt lifecycle
- [ ] Paper I syllabus content collected from an official source and activated
- [ ] A real, verified configuration approved and active
- [ ] The three checks above run against a real Supabase project

**Purpose** A reusable foundation that PDF, question-bank and OMR work can build on.
**Product step** 1 of 8. Product step 2, PDF intelligence and notes, is Stage 3 below.
**Depends on** The technical Stage 1 code.
**Planned modules** `modules/examination`, `services/database`, `shared/types`,
`shared/schemas`, `shared/constants`, `supabase/migrations`.
**Testing** Lint, typecheck, unit tests and production build pass. The database behaviour
has not been run against a live project: the migration is written but not applied.
**Completion criteria** Every rule above has a test, the migration applies from an empty
database, and no unverified value can become active.
**Documentation** `docs/examination/domain-model.md`, `configuration-lifecycle.md`,
`syllabus-versioning.md`, `attempt-lifecycle.md`.

---

## Stage 0 — Repository and architecture foundation

- [x] Top-level documentation set
- [x] Repository tree for three papers and shared capabilities
- [x] Layer rules and dependency direction
- [x] Paper II and Paper III placeholders
- [x] Development workflow and stage gates
- [x] Owner review and acceptance

**Purpose** Fix the structure before any feature exists.
**Depends on** Nothing.
**Planned modules** None. Documentation only.
**Deliverables** This file set, the tree, the ADRs.
**Testing** Links resolve; the tree matches the documentation; no placeholder claims a feature.
**Completion criteria** Owner accepts the tree and the layer rules; no code promised here exists.
**Documentation** All root documents plus `docs/`.

---

## Stage 1 — Authentication, database and core infrastructure

- [x] Next.js app that builds and runs locally
- [x] TypeScript strict mode, Tailwind, ESLint, Vitest wired
- [x] Environment validation with safe messages
- [x] Supabase browser and server clients, kept separate
- [x] Email and password: sign-up, sign-in, sign-out
- [x] Password reset request and new-password flow
- [x] Email confirmation and recovery link handling
- [x] Google OAuth initiation and callback handling
- [x] Configurable registration policy (`closed` default)
- [x] Protected routes via proxy and per-page guard
- [x] Session read from verified claims, never from the browser
- [x] API routes: session, profile, preferences
- [x] Migration 1: profiles, RLS, new-user trigger
- [x] Migration 2: user preferences, RLS, defaults
- [x] Unit tests for env, schemas, session, redirects, errors, route guard, rendering, migrations
- [x] `.github/workflows/ci.yml`: install, lint, typecheck, test, build
- [x] Documentation for setup, OAuth, registration, migrations, backups, security, API
- [ ] Sign-in and sign-out verified against a real Supabase project
- [ ] Both migrations applied and checked on that project
- [ ] Google OAuth configured and tested end to end

**Purpose** A running app with a signed-in user, an empty-but-migrated database, and CI.
**Depends on** Stage 0 acceptance.
**Planned modules** `apps/web`, `services/authentication`, `services/database`,
`services/config`, `shared/types`, `shared/schemas`, `supabase/migrations`.
**Deliverables** See the list above.
**Testing** Lint, typecheck, unit tests and production build pass. The three unchecked items
need a real project: the code paths exist but have not made a live Supabase call.
**Completion criteria** A user can sign in and out **on a real project**; CI passes on
`main`; the migrations apply from an empty database; no feature module is used yet.
**Documentation** `docs/setup/`, `docs/database/README.md`, `docs/security/README.md`,
`docs/api/README.md`, `docs/deployment/free-tier.md`.

**What remains before this stage can be ticked closed**

1. Create the free Supabase project and apply both migrations.
2. Add the two public values to `apps/web/.env.local`.
3. Test sign-up, sign-in, sign-out, reset and the protected routes.
4. Optionally configure Google OAuth and test it.
5. Push to GitHub so CI runs for the first time.

---

## Stage 2 — Paper I study foundation and syllabus

**Purpose** Paper I syllabus exists as structured, verifiable data, and the user can see it.
**Depends on** Stage 1.
**Planned modules** `modules/papers/paper-1/syllabus`, `services/database`.
**Deliverables**
- Syllabus model: subject → topic → subtopic, with a source reference per node.
- An import path for verified official syllabus content (manual, not scraped blindly).
- Read-only syllabus view in the temporary UI.
**Testing** Unit tests on the syllabus model and topic ordering; integration test on the
syllabus read endpoint.
**Completion criteria** Every Paper I topic traces to a cited official source; the tree
renders from the database; no invented topic exists.
**Documentation** Paper I syllabus source and version in `docs/examination/`.

---

## Stage 3 — PDF intelligence and notes

- [x] Private upload with byte-level type, size and quota checks
- [x] Private storage bucket, owner-scoped paths, signed links, storage usage
- [x] Digital PDF text extraction per page with page numbers preserved
- [x] Image-only and scanned page detection; page marked as needing OCR, never guessed
- [x] Provider-independent OCR interface; disabled default and an HTTP adapter
- [x] Page-count detection and chunked processing in sections of ten pages
- [x] Processing progress, failed-section tracking, retry of failed pages only
- [x] Idempotent page and section writes; no duplicate page on a re-run
- [x] Chapter and section organization, with detected chapters kept as suggestions
- [x] Page-text correction without changing the page number
- [x] Note creation, editing, review, approval, rejection and revisions
- [x] Seven-part study package outline with honest missing parts
- [x] Source traceability: note to page reference and excerpt
- [x] Optional syllabus mapping that never needs a reprocess
- [x] Original-file deletion that keeps extracted text and notes
- [x] AI generation interface that reports `provider_not_configured`
- [x] Migration 4 with seven tables, RLS, storage policies and note immutability
- [x] Unit and service tests for validation, extraction, chunking, retry, notes and deletion
- [x] Documentation of formats, OCR limits, storage, retention and traceability
- [ ] Migration 4 applied to a real Supabase project and checked there
- [ ] One real upload and processing run on that project
- [ ] A working OCR engine in production (needs a self-hosted service; not free-tier hosted)
- [ ] DOCX support (the extractor interface is ready; no adapter yet)
- [ ] AI generation adapters (Stage 6)

**Purpose** Upload a study file and get organized, page-traceable study material.
**Depends on** The technical Stage 1 code and its migrations. The official syllabus is **not**
a prerequisite: mapping is optional and can be added later without reprocessing.
**Planned modules** `modules/notes-intelligence`, `services/documents`, `services/storage`,
`services/ocr`, `services/background-jobs`, `services/ai`.
**Testing** Unit tests on formats, chunking, extraction, the OCR adapters, note rules and the
migration; service tests on upload, processing, retry, chapters, notes, traceability,
mapping and deletion with an in-memory database and storage. The fixture PDF is generated in
memory.
**Completion criteria** A real uploaded PDF produces page text, chapters and notes that keep
their page references; failures are reported, not hidden; the storage and OCR limits are
documented.
**Documentation** `docs/documents/README.md`, plus the module and service READMEs.

---

## Stage 4 — Question bank and MCQ engine

- [x] One question model for all papers; Paper II and Paper III stay reserved and empty
- [x] Status lifecycle with a review history for every step
- [x] Immutable versions; the answer key lives apart with no client grant
- [x] Optional syllabus mapping in four states; unmapped questions are usable
- [x] Source traceability to document, chapter, page range and excerpt
- [x] Exact duplicate blocked by a partial unique index; close wording warned
- [x] Single-answer MCQ editor with options, correct answer, explanation and tags
- [x] Provider-independent generation that reports `provider_not_configured`
- [x] Hybrid validation with blocked, review and auto-approve decisions
- [x] Topic practice with immediate feedback and no syllabus requirement
- [x] Subject test with an optional personal timer
- [x] Full simulation that refuses to start without an approved, active configuration
- [x] Palette, marked answers, saved answers, confirmation and single submission
- [x] Result view with score, correct answers, explanations and source references
- [x] Scoring reuses `modules/examination/scoring.ts` and the frozen rules
- [x] Attempts keep the exact version; submitted attempts are immutable
- [x] Migration 5: eight tables, key table with no grant, four functions, attempt extension
- [x] Functional screens: bank, editor, review queue, practice setup, test, result
- [x] Unit tests for rules, generation review, practice, schemas and the migration
- [x] Migration 5 applied to the real Supabase project and checked there
- [ ] AI provider adapters (Stage 6); generation is closed until then
- [ ] A real Paper I syllabus, so mapping can be confirmed
- [ ] Final visual design (later stage)

**Purpose** Practice MCQs with scoring, review and honest source tracking.
**Depends on** Stages 2 and 3. The official syllabus is not required: mapping is optional.
**Modules** `modules/question-bank`, `services/database/questions-repository`,
`services/database/practice-repository`.
**Testing** Unit tests on lifecycle, duplicates, validation, selection, practice rules,
scoring reuse, schemas and the migration file. No live database call was made.
**Completion criteria** Approved questions only reach practice; results keep the version they
used; no exam rule is hardcoded outside a configuration; the key never reaches the browser
before submission.
**Documentation** [docs/questions/README.md](docs/questions/README.md). **Operational
verification (2026-12-13)** Digital start/answer/submit/re-submit and cross-user denial
verified against the real project. Three defects found and fixed: `started_at` is now set at
insert, and migration 9 permits exactly the `submitted → evaluated` close while keeping
submitted attempts immutable otherwise.

---

## Stage 5 — OMR examination

**Status (2026-12-13)** Implemented and verified against the real project through the API
with deterministic synthetic scans, but **not hardware-verified** (no physical printer or
camera in the environment) and **not browser-verified signed-in** (preview sign-in is
blocked — see the verification record).

- [x] Timed full-paper simulation (digital OMR)
- [x] OMR sheet layout, printable PDF at 100% A4, linked to the correct attempt
- [x] Image upload (PNG/JPEG/WebP, ≤10 MB), marker/token detection, answer extraction
- [x] Manual-correction step before results are final; uncertain reads are flagged, never guessed
- [x] Result report: score, counts, per-question detail after evaluation only
- [x] Camera capture affordance (`capture="environment"`) and `camera=(self)` policy;
      physical camera still pending
- [x] Detection confidence clamped to the `numeric(3,3)` column range (fixes live 22003)
**Testing** Unit tests on mark detection with synthetic images; a fixture set of known
sheets; a manual fallback path when detection confidence is low.
**Completion criteria** A full simulation reproduces the official timing and marking from
verified configuration; low-confidence reads are flagged, never guessed silently.
**Documentation** OMR format and limits in `docs/examination/`; verification detail in
[docs/verification/stage4-stage5-operational.md](docs/verification/stage4-stage5-operational.md).

---

## Stage 6 — AI assistant and provider integration

**Status (2026-12-13)** Backend, page, migrations and tests exist for this stage.
Migrations 7 and 8 are applied to the dedicated project; chat (explicit mock provider),
conversations, memories, the answer-key guard and the shared rate limiter were verified
live through the API. Still open: a live provider (no `AI_*` secret), signed-in browser
verification at 375px/1280px, and an external storage provider (not approved).

- [x] Provider interface, router, timeout, retry and fallback
- [x] Ollama and OpenAI-compatible adapters, plus a marked local test provider
- [x] Retrieval over uploaded pages, notes, approved questions, submitted results and memory
- [x] Hybrid memory with categories, dedupe, user edit and user delete
- [x] Examination safety: open-attempt answer-key refusal, submitted-only results, page check
- [x] Migration 7: six AI tables, RLS, append-only turns, owner policies
- [x] Unit tests for routing, retrieval, memory, safety, citations, drafts and the migration
- [x] Documentation in `docs/ai/` and `docs/architecture/ai-providers.md`
- [x] Migration 7 applied to a real project (migrations 7–8 applied; 37 tables at that time, RLS on all)
- [ ] `/ai` verified in a browser on that project (API-verified; preview sign-in blocked)
- [ ] External object storage provider chosen and implemented (not approved; documents
      currently use the private Supabase bucket)

**Purpose** A study assistant for explanations and revision, with provider fallback.
**Depends on** Stages 2 to 4.
**Planned modules** `modules/ai-assistant`, `services/ai`, `services/ai/providers`.
**Deliverables**
- Provider interface with at least two adapters.
- Prompt templates per task: explain, quiz me, summarise notes.
- Per-user AI memory with clear boundaries and a reset control.
- Rate-limit and quota guard with a clear message to the user.
**Testing** Provider adapter tests with fake responses; routing and fallback tests; a test
that no key is required at build time.
**Completion criteria** Switching provider needs no module change; a provider outage falls
back and reports it; no exam fact is produced by AI as official.
**Documentation** `docs/architecture/ai-providers.md`, free-tier quotas per provider.

---

## Stage 7 — Current affairs

**Status: implemented** (as the requested Stage 6 task; see
`docs/verification/stage6-current-affairs.md`). Collection is manual-only
until the Stage 9 background agent provides a scheduler; no category claims
official PSC mapping.

Follow-ups implemented after the first pass (see
`docs/verification/current-affairs-followups.md`): stale-news banner, source
health levels with timing and entry counts, a check-all action that writes no
articles, a disabled watch list of failed feeds, five more verified Nepal
feeds, per-user bookmarks, story grouping, a 7/30-day review digest, article
archiving that keeps links, a batch AI action with a summary counter, and a
recorded owner row. The optional manual syllabus link exists as a column and
an owner-only endpoint; it has no picker yet, because the syllabus tree has no
verified topics to choose from.

**Purpose** A dated, taggable current-affairs stream linked to syllabus topics.
**Depends on** Stages 2 and 6.
**Planned modules** `modules/current-affairs`, `services/background-jobs`.
**Deliverables**
- Collection job with allowed sources only.
- Tagging to Paper I topics.
- Daily and weekly review view.
- Legal, copyright-safe summarising. Store links and short summaries, not full articles.
**Testing** Unit tests on date windows and tagging; a job test with a fixed fixture.
**Completion criteria** No copyrighted full text is stored; sources are cited; a stale job
shows a visible warning.
**Documentation** Source policy in `docs/examination/` and retention in `docs/database/`.

---

## Stage 8 — Progress, analytics and revision

**Purpose** Show where the user is strong and weak, and what to revise next.
**Depends on** Stages 4 to 7.
**Planned modules** `modules/progress-analytics`, `modules/papers/paper-1/study-workflows`.
**Deliverables**
- Per-topic accuracy and coverage.
- Weak-area detection with a rule that is documented and testable.
- Revision queue and a simple daily study plan.
**Testing** Unit tests on every metric definition with fixed input data.
**Completion criteria** Every number on screen has a documented definition and a test.
**Documentation** Metric definitions in `docs/architecture/`.

---

## Stage 9 — Notifications and background agent

**Purpose** Reminders and scheduled work that runs without the user present.
**Depends on** Stages 7 and 8.
**Planned modules** `modules/notifications`, `services/background-jobs`.
**Deliverables**
- Scheduled jobs: current affairs, digests, revision reminders.
- Notification preferences and a quiet-hours rule.
- Job run log with failure visibility.
**Testing** Unit tests on schedule calculation; a job test with an injected clock.
**Completion criteria** A failed job is visible and retryable; no job runs without a limit;
free-tier job limits documented.
**Documentation** `docs/deployment/` job schedule and limits.

---

## Stage 10 — Security, testing and production readiness

**Purpose** Make the platform safe and reliable enough to depend on daily.
**Depends on** Stages 1 to 9.
**Planned modules** All. Cross-cutting review.
**Deliverables**
- Row-level security review on every table.
- Access control review on every endpoint.
- Full test pass, coverage report, and a written known-limits list.
- Backup and restore check.
- Deployment workflow, added only now.
- Nonce-based CSP, replacing the current `'unsafe-inline'` allowance.
**Testing** Integration and end-to-end suite; a restore drill.
**Completion criteria** Every table has a tested access rule; a restore works; the known
limits are written down.
**Documentation** `docs/security/`, `docs/deployment/`, a release note.

---

## Reserved tracks — Paper II and Paper III

Both exist in the structure and stay empty. Neither is a "future addition to be fitted
in later". Their folders, docs and shared-capability hooks are already in place.

| Track | Structure | Documentation | Implementation |
|---|---|---|---|
| Paper II | Present | Placeholder written | Empty |
| Paper III | Present | Placeholder written | Empty |

To start either track, these must come first:

1. Verified official PSC material for that paper: syllabus, pattern, marking.
2. An ADR recording the source and the date.
3. A paper configuration file with the verified values.
4. A chapter in `docs/examination/` describing the paper.
5. A roadmap table row giving it stages.

Until then, the folders stay empty and no one adds rules "just as a guess".
