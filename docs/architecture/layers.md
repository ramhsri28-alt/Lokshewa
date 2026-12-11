# Layers and Direction

## Layers

```
┌──────────────────────────────────────────────┐
│ apps/web        presentation + API routes     │
├──────────────────────────────────────────────┤
│ modules/*       domain rules per capability   │
├──────────────────────────────────────────────┤
│ services/*      auth, db, storage, ocr, ai, jobs │
├──────────────────────────────────────────────┤
│ outside world   Supabase, model APIs, OCR     │
└──────────────────────────────────────────────┘
        shared/*  is a leaf, imported by all
```

## Allowed imports

| From | May import |
|---|---|
| `apps/web` | `modules`, `services` (server side only), `shared` |
| `modules/*` | `services`, `shared` |
| `services/*` | `shared` |
| `shared/*` | Nothing from this repository |

Forbidden:

- `shared` → `modules`, `services`, `apps`
- `modules` → `apps`
- `modules` → a UI library
- `services` → `modules`
- `paper-x` → `paper-y`
- any browser component → `services/database`

## One request path

Example: the user submits a practice answer.

```
1. app/api/practice/submit/route.ts
     parse the body with the schema in shared/schemas
     check the session with services/authentication
2. modules/papers/paper-1/mcq-practice
     decide the rules: is this answer allowed, what does the paper configuration say
3. modules/mcq-engine
     score the answer
4. services/database
     save the attempt through a repository function
5. route.ts
     return the response shape defined in shared/schemas
```

Each step has one job. The UI only displays the response. A new UI changes step 1's caller
and nothing else.

## Rules of thumb

- A module function should be callable from a test without a browser or a network.
- A service function is the only place that knows a vendor's API.
- A schema is the only place that knows a payload shape.
- If a rule differs per paper, it is a value in paper configuration, not a branch.
