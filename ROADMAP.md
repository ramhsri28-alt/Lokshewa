# Roadmap

Ten stages, in order. A stage opens only when the previous stage meets its completion
criteria. **A folder existing is not completion.**

Status now: **Stage 0 in progress.** Stage 0 is done when the owner accepts this
structure and documentation.

Legend: `[ ]` not started · `[~]` in progress · `[x]` complete

---

## Stage 0 — Repository and architecture foundation

- [x] Top-level documentation set
- [x] Repository tree for three papers and shared capabilities
- [x] Layer rules and dependency direction
- [x] Paper II and Paper III placeholders
- [x] Development workflow and stage gates
- [ ] Owner review and acceptance

**Purpose** Fix the structure before any feature exists.
**Depends on** Nothing.
**Planned modules** None. Documentation only.
**Deliverables** This file set, the tree, the ADRs.
**Testing** Links resolve; the tree matches the documentation; no placeholder claims a feature.
**Completion criteria** Owner accepts the tree and the layer rules; no code promised here exists.
**Documentation** All root documents plus `docs/`.

---

## Stage 1 — Authentication, database and core infrastructure

**Purpose** A running app with a signed-in user, an empty-but-migrated database, and CI.
**Depends on** Stage 0 acceptance.
**Planned modules** `apps/web`, `services/authentication`, `services/database`,
`shared/types`, `shared/schemas`, `supabase/migrations`.
**Deliverables**
- Next.js app that builds and runs.
- Sign-in flow (method from Q5).
- First migration: users and profiles only.
- API contract for the health and session endpoints.
- `.github/workflows/ci.yml` running typecheck, lint and unit tests.
**Testing** Typecheck, lint, unit tests for session helpers, one integration test on the
session endpoint.
**Completion criteria** A user can sign in and out; CI passes on `main`; the migration
applies from an empty database; no feature module is used yet.
**Documentation** `docs/database/README.md`, `docs/security/README.md`, the first API
contracts, deployment notes for the chosen host.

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

**Purpose** Upload a study PDF and get structured, topic-linked notes.
**Depends on** Stage 2.
**Planned modules** `modules/notes-intelligence`, `modules/papers/paper-1/pdf-intelligence`,
`modules/papers/paper-1/notes`, `services/storage`, `services/ocr`.
**Deliverables**
- Upload with size and type limits.
- Text extraction pipeline; OCR only if Q6 says yes.
- Topic mapping of extracted text to Paper I syllabus.
- Notes editor and viewer.
**Testing** Unit tests on chunking and mapping; integration test on the upload and
extract path with a small fixture PDF; no live OCR in tests.
**Completion criteria** A real PDF produces notes linked to real topics; failures are
reported, not hidden; storage limits documented.
**Documentation** `docs/deployment/free-tier.md` storage limits; retention policy (Q12).

---

## Stage 4 — Question bank and MCQ engine

**Purpose** Practice MCQs with scoring, review and weak-topic tracking.
**Depends on** Stages 2 and 3.
**Planned modules** `modules/question-bank`, `modules/mcq-engine`,
`modules/papers/paper-1/{question-bank,mcq-practice}`.
**Deliverables**
- Question model with topic, difficulty, source and validity state.
- Manual entry and import; generated questions stay `draft` until validated.
- Practice session engine: selection, timing, scoring, review.
- Paper configuration holds count, marks and negative marking (Q3 verified).
**Testing** Unit tests on scoring and selection; integration test on session start and
submit; property test that scoring cannot pass an unverified question.
**Completion criteria** Verified questions only reach practice; attempt results are
stored per topic; no exam rule is hardcoded outside paper configuration.
**Documentation** `docs/api` contracts for sessions; `docs/examination/` paper config rules.

---

## Stage 5 — OMR examination

**Purpose** Full paper simulation with OMR sheets and evaluation.
**Depends on** Stage 4.
**Planned modules** `modules/omr-engine`, `modules/papers/paper-1/exam-simulation`.
**Deliverables**
- Timed full-paper simulation.
- OMR sheet layout per Q4, image upload, mark detection.
- Manual-correction step before results are final.
- Result report: score, time, section accuracy.
**Testing** Unit tests on mark detection with synthetic images; a fixture set of known
sheets; a manual fallback path when detection confidence is low.
**Completion criteria** A full simulation reproduces the official timing and marking from
verified configuration; low-confidence reads are flagged, never guessed silently.
**Documentation** OMR format and limits in `docs/examination/`.

---

## Stage 6 — AI assistant and provider integration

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
