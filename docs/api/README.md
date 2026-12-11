# API

**State** Stage 1 has three endpoints. Everything else is still a plan.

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

## Planned endpoint groups (not implemented)

| Group | Stage | Purpose |
|---|---|---|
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
