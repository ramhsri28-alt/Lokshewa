# API

**No endpoints exist yet.** This page defines the conventions each endpoint will follow.

## Conventions

- Endpoints live under `apps/web/app/api/...` (Next.js route handlers).
- Paths are nouns, plural, versioned from the start: `/api/v1/practice-sessions`.
- Request and response bodies use the schemas in `shared/schemas`. One schema, both sides.
- Every handler runs the same order: validate input → check session → call a module →
  call a service → return the schema shape.
- Errors return a stable shape: `{ error: { code, message, details? } }`.
- No handler contains a business rule. Rules live in `modules/*`.
- No handler talks to Supabase directly. It calls `services/database`.
- A handler never calls an AI provider directly. It calls `modules/ai-assistant` or
  `services/ai`.

## Planned endpoint groups (not implemented)

| Group | Stage | Purpose |
|---|---|---|
| `/api/v1/auth/*` | 1 | Session status, sign out |
| `/api/v1/syllabus` | 2 | Read Paper I syllabus for a paper id |
| `/api/v1/documents` | 3 | Upload, list, extract |
| `/api/v1/notes` | 3 | Read and edit notes |
| `/api/v1/questions` | 4 | List, create, validate |
| `/api/v1/practice-sessions` | 4 | Start, answer, submit, review |
| `/api/v1/exam-sessions` | 5 | Start, submit, OMR upload, result |
| `/api/v1/assistant` | 6 | Ask, stream, reset memory |
| `/api/v1/affairs` | 7 | List, tag, mark read |
| `/api/v1/progress` | 8 | Stats, weak areas, revision queue |
| `/api/v1/notifications` | 9 | Preferences, test send |

## Contract file per endpoint

When an endpoint is added, document it here:

```
### POST /api/v1/practice-sessions
Auth: required
Request:  PracticeSessionStartRequest   (shared/schemas/practice.ts)
Response: PracticeSessionStartResponse  (shared/schemas/practice.ts)
Errors:   400 invalid_input, 401 unauthenticated, 409 no_questions_available
Notes:    paper config decides count and time
```

## Stability

The contract is the promise to the UI. Changing a field name is a breaking change:
add the new field, keep the old one for one stage, then remove it and record the change.
