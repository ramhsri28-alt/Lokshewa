# API

**State** Authentication, profile, preferences, examination, document, note, question-bank and
practice endpoints. Everything else is still a plan.

## Conventions

- Endpoints live under `apps/web/app/api/...` (Next.js route handlers).
- Paths are nouns, plural, versioned from the start: `/api/v1/preferences`.
- Request and response bodies use the schemas in `shared/schemas`. One schema, both sides.
- Every handler runs the same order: validate input → check session → call a service →
  return the schema shape.
- Success: `{ "data": ..., "error": null }`.
- Failure: `{ "data": null, "error": { "code", "message", "details?" } }`.
- Session-dependent responses send `Cache-Control: no-store`.
- No handler contains a business rule. No handler talks to Supabase directly; it calls
  `services/database` or `services/authentication`.
- A handler never returns a vendor error or a secret.

## Implemented endpoints

### GET /api/v1/auth/session

Auth: optional. Answers whether a verified session exists.

```
Response 200: { data: { user: { id, email } | null, profile: Profile | null }, error: null }
Response 503: config_error  — Supabase environment values are missing
```

Anonymous visitors get `{ data: null, error: null }` with status 200. This is not an error.

### GET /api/v1/profile

Auth: required (`401 unauthenticated`).

```
Response 200: { data: Profile | null, error: null }
```

### PATCH /api/v1/profile

Auth: required.

```
Request:  { displayName: string }        (shared/schemas/preferences.ts)
Response 200: { data: Profile, error: null }
Errors:   400 invalid_input, 401 unauthenticated, 503 config_error
```

### GET /api/v1/preferences

Auth: required.

```
Response 200: { data: { userId, preferredLanguage, timezone, createdAt, updatedAt } | null, error: null }
```

### PATCH /api/v1/preferences

Auth: required.

```
Request:  { preferredLanguage: 'ne' | 'en', timezone: string }   (IANA name)
Response 200: { data: UserPreferences, error: null }
Errors:   400 invalid_input, 401 unauthenticated, 503 config_error
```

### GET /api/v1/examination

Auth: required. Reference data for the temporary overview. No configuration values.

```
Response 200: { data: { papers: PaperOverview[] }, error: null }
```

Each paper reports its status, readiness, syllabus version count, active version label,
number of syllabus rows, and configuration status. A paper with no configuration reports
`null`, never a made-up value.

### GET /api/v1/examination/attempts

Auth: required. The signed-in user's attempts, newest first.

```
Response 200: { data: { attempts: ExaminationAttempt[] }, error: null }
```

### POST /api/v1/examination/attempts

Auth: required. Creates a draft attempt.

```
Request:  { paperCode: 'paper-1' | 'paper-2' | 'paper-3' }
Response 201: { data: ExaminationAttempt, error: null }
Errors:   400 invalid_input, 401 unauthenticated,
          404 not_found (unknown paper),
          409 examination_not_ready (no approved, active, open configuration)
```

### GET /api/v1/examination/attempts/:attemptId

Auth: required. Returns `{ attempt, questions }`. Another user's attempt is
`404 not_found`, never exposed.

### POST /api/v1/examination/attempts/:attemptId/start

Auth: required. `draft` to `in_progress`. `409 conflict` for any other state.

### PATCH /api/v1/examination/attempts/:attemptId/answers

Auth: required. Saves selected options, review marks and unanswered state.

```
Request:  { answers: [{ questionReference, position, questionType,
                        optionCount?, selectedOptions, markedForReview }] }
Response 200: { data: { questions: AttemptQuestion[] }, error: null }
Errors:   400 invalid_input (schema, duplicate position, duplicate reference),
          409 conflict (attempt submitted or evaluated)
```

### POST /api/v1/examination/attempts/:attemptId/submit

Auth: required. `in_progress` to `submitted` and sets `submitted_at`.

There is no evaluation endpoint. Evaluation needs a verified answer key, and the question
bank does not exist yet.

## Documents (implemented)

Auth: required on every call. Another user's document is `404 not_found`, never exposed.

| Endpoint | Does |
|---|---|
| `GET /api/v1/documents` | The user's documents and original-file usage |
| `POST /api/v1/documents` | Multipart upload: `file`, optional `title` and `description`. Returns `201`; processing starts after the response |
| `GET /api/v1/documents/:id` | Document, pages, processing sections, chapters, sections, notes, sources, storage, OCR state, mapping topics |
| `PATCH /api/v1/documents/:id` | Title, description, optional syllabus mapping |
| `DELETE /api/v1/documents/:id` | Delete the document and its content |
| `DELETE /api/v1/documents/:id?scope=original` | Delete only the original file; keep extracted text, chapters and notes |
| `POST /api/v1/documents/:id/process` | Queue processing, a page range, or `{ retryFailedOnly: true }`; returns `202` |
| `GET /api/v1/documents/:id/pages` | Extracted text per page |
| `PATCH /api/v1/documents/:id/pages/:pageNumber` | Correct one page text |
| `GET /api/v1/documents/:id/chapters` | Chapter list |
| `POST /api/v1/documents/:id/chapters` | Create a chapter by hand |
| `POST /api/v1/documents/:id/chapters/suggest` | Suggest chapters from detected headings |
| `PATCH`, `DELETE /api/v1/documents/:id/chapters/:chapterId` | Rename, re-range, confirm, map or delete |
| `POST /api/v1/documents/:id/chapters/:chapterId/sections` | Add a section |
| `POST /api/v1/documents/:id/chapters/:chapterId/notes` | Create a deterministic chapter-notes draft |
| `PATCH`, `DELETE /api/v1/documents/:id/sections/:sectionId` | Edit or delete a section |
| `GET /api/v1/documents/:id/file` | Check ownership, then redirect to a two-minute signed link |

Errors: `400 invalid_input`, `401 unauthenticated`, `404 not_found`, `409 conflict`
(already processing, original deleted, no failed page, no heading evidence), `413`
`file_too_large` or `quota_exceeded`, `415 unsupported_format`, `503 storage_unavailable`.

## Notes (implemented)

| Endpoint | Does |
|---|---|
| `GET /api/v1/notes?documentId=&status=&kind=` | The user's notes |
| `POST /api/v1/notes` | Create a note with a source page list |
| `GET /api/v1/notes/:noteId` | Note, sources, document and chapter titles |
| `PATCH /api/v1/notes/:noteId` | Edit title, body, language, kind, source pages, optional mapping |
| `DELETE /api/v1/notes/:noteId` | Delete the note and its sources |
| `POST /api/v1/notes/:noteId/status` | `{ status }`: needs review, approved or rejected |
| `POST /api/v1/notes/:noteId/revision` | Copy an approved note into a new draft |

An approved note cannot be edited: the API answers `409 conflict`. Approval needs a body and
at least one source page for a note about a document.

## Question bank (implemented)

Auth: required on every call. The answer key is never part of a list or a practice response.

| Endpoint | Does |
|---|---|
| `GET /api/v1/questions?paperId=&status=&subjectId=&chapterId=&topicId=&documentId=&tag=&search=&unmappedOnly=&limit=` | The user's questions with tags and stats |
| `POST /api/v1/questions` | Create a draft with options, one correct position, sources, tags and optional mapping |
| `GET /api/v1/questions/:id` | Detail with options and correctness (owner's editor only), sources, versions, reviews |
| `PATCH /api/v1/questions/:id` | Edit. A content change creates a version and returns an approved question to review |
| `POST /api/v1/questions/:id/status` | `{ status, reason }`: approve, reject, archive, return or restore |
| `POST /api/v1/questions/duplicates` | `{ stem, excludeId? }` returns `{ exactId, similarity }` |
| `POST /api/v1/questions/generate` | Candidates from extracted pages; `503 provider_not_configured` without a provider |

Errors: `400 invalid_input`, `401 unauthenticated`, `404 not_found`, `409 conflict` (exact
duplicate, archived edit, illegal status change), `503 provider_not_configured`.

## Practice (implemented)

| Endpoint | Does |
|---|---|
| `GET /api/v1/practice` | Past attempts, per-paper readiness and available approved counts |
| `POST /api/v1/practice` | Start `topic_practice`, `subject_test` or `exam_simulation` |
| `GET /api/v1/practice/:attemptId` | Attempt with saved answers. No correct option and no explanation |
| `PATCH /api/v1/practice/:attemptId/answers` | Save one or more selections and review marks |
| `POST /api/v1/practice/:attemptId/check` | Topic practice only: correctness and explanation of one answered question |
| `POST /api/v1/practice/:attemptId/submit` | Submit once, grade with the frozen rules, store the result |
| `GET /api/v1/practice/:attemptId/result` | Stored result with correct options and sources; refused before submission |

Errors: `400 invalid_input`, `401 unauthenticated`, `404 not_found`, `409 conflict` (closed
attempt, overdue answer save, result before submission, check outside topic practice),
`409 examination_not_ready` (no usable configuration for a simulation).

## Planned endpoint groups (not implemented)

| Group | Stage | Purpose |
|---|---|---|
| `/api/v1/syllabus` | 2 | Read Paper I syllabus for a paper id |
| `/api/v1/exam-sessions` | 5 | Start, submit, OMR upload, result |
| `/api/v1/assistant` | 6 | Ask, stream, reset memory |
| `/api/v1/affairs` | 7 | List, tag, mark read |
| `/api/v1/progress` | 8 | Stats, weak areas, revision queue |
| `/api/v1/notifications` | 9 | Preferences, test send |

## Server actions

The forms use server actions, not these endpoints, because the action can set the session
cookie directly. They share the same services and schemas.

| Action | File | Does |
|---|---|---|
| `signInAction` | `apps/web/app/actions/auth.ts` | Email and password sign-in |
| `signUpAction` | same | Registration, subject to the registration policy |
| `googleSignInAction` | same | Starts Google OAuth |
| `requestPasswordResetAction` | same | Sends the reset email |
| `setNewPasswordAction` | same | Sets a new password on a recovery session |
| `signOutAction` | same | Clears the session |
| `updateSettingsAction` | `apps/web/app/actions/settings.ts` | Saves display name and preferences |

## Stability

The contract is the promise to the UI. Changing a field name is a breaking change:
add the new field, keep the old one for one stage, then remove it and record the change.
