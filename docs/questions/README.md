# Question bank and MCQ practice

**State** Implemented in code as product step 3. Migration 5 is written but not applied, because
no Supabase project is configured. No question exists until the owner writes one. No AI provider
is configured, so generation reports `provider_not_configured`.

## One bank for three papers

Every paper uses the same question tables and the same modules. `questions.paper_id` is the only
thing that separates them. Paper I is the only paper with structure today. Paper II and Paper III
stay reserved and empty: no subject, topic, question or configuration is created for them, and the
bank cannot invent one.

## Where the code lives

| Layer | Files |
|---|---|
| Rules (pure) | `modules/question-bank/questions.ts`, `duplicates.ts`, `validation.ts`, `selection.ts`, `practice.ts` |
| Generation | `modules/question-bank/generation.ts` (provider interface and review pipeline) |
| Orchestration | `modules/question-bank/question-service.ts`, `practice-service.ts` |
| Data | `services/database/questions-repository.ts`, `practice-repository.ts` |
| Contracts | `shared/constants/question-bank.ts`, `shared/types/question-bank.ts`, `shared/schemas/question-bank.ts` |
| API | `apps/web/app/api/v1/questions*`, `apps/web/app/api/v1/practice*` |
| UI | `/questions`, `/questions/new`, `/questions/[id]`, `/questions/review`, `/practice`, `/practice/[attemptId]`, `/practice/[attemptId]/result` |
| Schema | `supabase/migrations/20261214000000_create_question_bank.sql` |

## Question lifecycle

```
draft ──► needs_review ──► approved ──► archived
  ▲            │  ▲           │            │
  │            ▼  │           ▼            │
  └──────── rejected         needs_review  │
  └───────────────────────────────── draft ┘
```

- A question starts as `draft`. Only `approved` questions reach practice or a simulation.
- An edit to an approved question creates a new version and sets the status to `needs_review`. It
  is never silently re-approved.
- `archived` is read-only. The only move is back to `draft` (restore). Past attempts keep the
  version they used.
- A rejected question stays in the bank. Nothing deletes it automatically.
- Every status change appends a row to `question_reviews`.

## Versions

- `question_versions` stores an immutable snapshot of the wording, explanation, difficulty and the
  option text at one revision. It never stores the answer key.
- `question_version_keys` stores the correct option numbers per version. It has row-level security
  enabled, no grant to any client role and no policy, so only a database function can read it.
- Versions are created by `create_question_version`, which checks ownership and appends the next
  number. A client cannot rewrite an old version.
- An attempt stores `question_version_id` and a frozen snapshot of the stem and options. Editing or
  archiving the question later does not change a stored result.

## Optional syllabus mapping

- A question can be created without any subject, chapter or topic.
- Mapping states: `unmapped`, `suggested`, `confirmed`, `needs_review`.
- `confirmed` requires a real topic id. No topic is invented.
- Lists come from the stored `subjects`, `chapters` and `topics` rows. Paper I has none yet, so the
  editor shows "No stored topic is available" and the question stays unmapped.
- Topic practice works with unmapped questions.

## Source traceability

Each question can have up to five `question_sources` rows:

| Field | Meaning |
|---|---|
| `document_id` | The uploaded document it came from |
| `document_chapter_id` | The chapter inside that document, when known |
| `page_number`, `page_end` | The page or page range |
| `excerpt` | The supporting text. Filled from the page text when omitted |
| `source_type` | `document`, `manual` or `other` |
| `verification_status` | `unverified`, `page_checked`, `original_deleted`, `not_applicable` |

- A question with no source is labelled "unsourced" in the bank, on the detail page and in a result.
- A page number is checked against the stored page when the source is saved.
- When the original file was deleted, the metadata stays and the UI says that a direct page check
  is no longer possible. `questions.source_document_id` is kept (`on delete set null`), and the
  question itself is never deleted.

## Duplicate detection

- `duplicate_key` is the normalised stem (lower case, punctuation removed, whitespace collapsed).
- A partial unique index `(user_id, duplicate_key) where status <> 'archived'` blocks an exact live
  duplicate. An archived question is exempt, so its wording can be reused.
- Close wording is reported as a warning with a similarity score, never merged automatically.
- The editor calls `/api/v1/questions/duplicates` before saving.

## AI generation

- The interface `QuestionGenerationProvider` has one honest default:
  `unconfiguredQuestionGenerationProvider`, which returns `provider_not_configured` and stores
  nothing. There is no fake generator and no paid key.
- A provider response is a candidate only. `reviewGeneratedCandidates` passes it through:
  - structural validation (single correct answer, options, lengths);
  - hybrid validation (`validateQuestionSignals`) with separate checks for source support,
    extraction quality, answer support, explanation presence, clarity and ambiguity, and
    duplicate similarity;
  - a cited page that the app did not send is rejected;
  - a near duplicate at or above 0.95 is blocked; an exact duplicate is blocked.
- Decisions: `blocked`, `review`, `auto_approve`. Only a generated candidate with every required
  signal and confidence at or above 0.85 can be auto-approved, and only when the caller sends
  `autoApprove: true`. Otherwise it is stored as `needs_review`.
- A stored generated question keeps its provider, model and review row. A rejected or blocked
  candidate is reported, not silently dropped.

## Practice modes

| Mode | Selection | Timer | Feedback | Marking |
|---|---|---|---|---|
| Topic practice | Any approved question, optional subject/chapter/topic/document filter | None (personal timer not required) | Immediate after each check | Personal settings, default 1 mark and 0 penalty |
| Subject test | Approved questions of one subject | Optional personal timer | After submission | Personal settings |
| Full simulation | Approved questions of the paper | Only from an approved, active configuration | After submission | Only from that configuration |

- Question count is configurable from 1 to 100. Randomisation is seeded so a frozen attempt can be
  reproduced.
- The full simulation is closed unless `canStartAttempt` accepts the latest active configuration.
  With no configuration it shows "not ready" and the recorded reason. It never borrows a duration,
  a count, marks or a penalty. The other two modes still work.
- Only approved questions are selected. A shortfall is reported: the attempt starts with the
  questions that exist and the frozen rule records the real count.

## Test-taking interface

- Navigation: previous, next, and a question palette with answered, marked and current states.
- Every selection or mark is saved to the server as it happens; a reload keeps the answers.
- Timer shown when the frozen rules carry one; at zero the attempt submits itself.
- Submit asks for confirmation, states the answered count, and cannot run twice: a second submit
  returns the stored result.
- Before submission, no response contains a correct option or an explanation.
- After submission: score, maximum, correct, wrong, unanswered, penalty, duration, the exact version
  wording, the correct option, the explanation and the source reference of each question.

## Scoring

- Practice reuses `modules/examination/scoring.ts`: `evaluateResponse`, `summarizeScore` and
  `hasPassed`. There is no second scoring engine.
- A correct answer earns the marks per question. A wrong answer loses the configured penalty. An
  unanswered question loses nothing.
- Negative marking is a value, never assumed official. It is frozen on the attempt and shown with
  its source: `practice_default` or `configuration`.
- Passing marks exist only when an examination configuration carries them. Practice reports no pass
  or fail claim.

## Answer-key protection

- `question_version_keys` has RLS on, no grant to `anon` or `authenticated`, and no policy.
- Reads happen only through security-definer functions that check `auth.uid()` and the attempt
  state:
  - `get_question_key` for the owner's editor;
  - `check_practice_answer` for topic practice only;
  - `grade_practice_attempt` for a submitted attempt.
- The API never selects the key for a list, an attempt view or a result before submission.
- Limit: the owner can read their own question versions and explanations directly through
  PostgREST, because those rows are theirs. The key table stays closed. During an attempt the API
  sends no explanation, but a user who queries their own notes and questions directly can see the
  material they wrote. This is documented rather than hidden.

## Historical integrity

- Attempts are immutable once submitted: the existing trigger from migration 3 refuses an update.
- Attempt questions keep the exact `question_version_id` and a snapshot of the stem, options and
  difficulty.
- `practice_attempt_results` is insert-only, with one row per attempt question. It stores the
  selected options, the correct positions and the awarded marks.
- An archived question stays readable in its result. Its version snapshot is not deleted.
- Re-grading reuses the frozen rules, so the same attempt produces the same score.

## Progress data

Stored per attempt: date, paper, subject/chapter/topic, mode, difficulty, correct, wrong,
unanswered, time, and the questions answered wrongly. There is no mastery score, no spaced
repetition and no ranking. Stage 8 owns analytics.

## API

| Endpoint | Does |
|---|---|
| `GET /api/v1/questions?paperId=&status=&search=&unmappedOnly=` | List with tag map and stats |
| `POST /api/v1/questions` | Create a draft with options, key, sources and tags |
| `GET /api/v1/questions/:id` | Detail with options, key, sources, versions and review history |
| `PATCH /api/v1/questions/:id` | Edit; a content change creates a version |
| `POST /api/v1/questions/:id/status` | `{ status, reason }` |
| `POST /api/v1/questions/duplicates` | `{ stem, excludeId? }` warning |
| `POST /api/v1/questions/generate` | Candidates from extracted pages; 503 without a provider |
| `GET /api/v1/practice` | Past attempts, per-paper readiness and available counts |
| `POST /api/v1/practice` | Start a mode |
| `GET /api/v1/practice/:attemptId` | Attempt and saved answers, no key |
| `PATCH /api/v1/practice/:attemptId/answers` | Save selections and marks |
| `POST /api/v1/practice/:attemptId/check` | Topic practice only |
| `POST /api/v1/practice/:attemptId/submit` | Submit once, grade and store |
| `GET /api/v1/practice/:attemptId/result` | Stored result, refused before submission |

Validation uses the Zod schemas in `shared/schemas/question-bank.ts`. Errors use the stable codes
in `shared/types/api.ts`. `provider_not_configured` answers `503`.

## Environment variables

No new variable is required for the question bank or practice. The pages and endpoints need the
existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

For generation, `AI_QUESTION_PROVIDER` is optional. It selects a provider name; no adapter exists
yet, so any value other than `none` still reports `provider_not_configured`. No key is read and no
paid call is possible.

## Free-tier limits

- Everything here runs on the Supabase free plan: 26 tables, row-level security, and ordinary
  row inserts. No storage is added by this stage.
- Practice attempts are small rows. A personal bank of a few thousand questions stays far below
  the free plan row limit.
- Generation needs no quota because no provider is configured. When a free provider is added in
  Stage 6, its per-minute and per-day quota is the real limit and must be documented there.

## Implemented vs pending

Implemented:

- Question bank for Paper I with optional mapping, tags, sources, versions, review history and
  duplicate blocking.
- Single-answer MCQ only. No other type is offered.
- Three practice modes with a saved attempt, a palette, marked answers, a timer where configured,
  confirmation, single submission and a stored result.
- Scoring reuses the examination engine and the frozen rules.
- Answer-key table with no client grant and function-only reads.
- Unit tests for the rules, the generation review, practice rules, schemas and the migration file.

Pending:

- Migration 5 applied and exercised on a real Supabase project. RLS, the three functions and the
  attempt extension have not run against Postgres here.
- AI provider adapters. Generation cannot produce a question today.
- Multiple-answer and other question types (out of scope for this stage).
- A final visual design. The pages are functional and plain.
- OMR examination, which is the next approved step.

## Tests

```
tests/unit/question-bank/rules.test.ts        lifecycle, drafts, duplicates, validation, selection
tests/unit/question-bank/generation.test.ts   provider default, review pipeline, blocking
tests/unit/question-bank/practice.test.ts     modes, readiness, frozen rules, scoring, feedback
tests/unit/schemas/question-bank.test.ts      request contracts
tests/unit/database/question-bank-migrations.test.ts  RLS, grants, key protection, extensions
```
