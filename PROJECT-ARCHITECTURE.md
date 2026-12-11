# Project Architecture

This document explains what lives where, and which rules hold the structure together.

The design goal: **build for three papers from day one, but build the features in stages,
and let the frontend be replaced without a backend rewrite.**

---

## 1. Repository tree

```
loksewa-desk/
│
├── README.md                        Project overview and status
├── PROJECT-ARCHITECTURE.md          This file: layers, tree, rules
├── DEVELOPMENT-WORKFLOW.md          Stages, branch policy, checks
├── REQUIREMENTS.md                  Scope, non-goals, open questions
├── ROADMAP.md                       Stage 0-10 with exit criteria
├── CONTRIBUTING.md                  Rules for people and coding agents
├── .gitignore / .editorconfig
│
├── docs/
│   ├── architecture/                Layer rules, diagrams, data flow
│   │   └── adr/                     Architecture Decision Records
│   ├── database/                    Schema plans, conventions, migration policy
│   ├── api/                         API contract conventions
│   ├── security/                    Auth, data protection, secrets policy
│   ├── deployment/                  Hosting plan, free-tier limits
│   └── examination/                 Paper separation, official-source policy
│
├── apps/
│   └── web/                         Next.js app: presentation only (placeholder)
│
├── modules/                         Business logic, grouped by capability
│   ├── papers/
│   │   ├── paper-1/                 The only paper under active development
│   │   │   ├── syllabus/            Syllabus model and mapping (empty)
│   │   │   ├── question-bank/       Paper I question sources and validation
│   │   │   ├── mcq-practice/        Practice sessions, per-topic drill
│   │   │   ├── exam-simulation/     Timed full-paper simulation
│   │   │   ├── notes/               Paper I notes and revision sheets
│   │   │   ├── pdf-intelligence/    PDF extraction, OCR, notes generation
│   │   │   └── study-workflows/     Study plans and daily loops
│   │   ├── paper-2/                 Structure only, documentation only
│   │   └── paper-3/                 Structure only, documentation only
│   │
│   ├── question-bank/               Shared: question model, import, validation
│   ├── mcq-engine/                  Shared: scoring, timing, attempt state
│   ├── omr-engine/                  Shared: OMR sheet parsing and marking
│   ├── notes-intelligence/          Shared: PDF/OCR to structured notes
│   ├── current-affairs/             Shared: collection, tagging, retention
│   ├── ai-assistant/                Shared: assistant behaviour, prompts, memory use
│   ├── progress-analytics/          Shared: progress, weak areas, revision signals
│   └── notifications/               Shared: reminders and digests
│
├── services/                        Technical access to the outside world
│   ├── ai/                          Provider adapters and routing
│   │   └── providers/               One adapter per provider (empty)
│   ├── database/                    Supabase client and repositories
│   ├── authentication/              Sign-in, session, authorization checks
│   ├── storage/                     File upload and retrieval
│   ├── ocr/                         OCR provider adapter
│   └── background-jobs/             Scheduled tasks and queue workers
│
├── shared/                          Code with no dependencies of its own
│   ├── types/                       Domain types shared by all layers
│   ├── schemas/                     Validation schemas (input/output contracts)
│   ├── utilities/                   Small pure helpers
│   └── constants/                   Fixed names, limits, enums
│
├── supabase/
│   ├── migrations/                  Forward-only SQL migrations (empty)
│   └── seed/                        Non-official test fixtures only (empty)
│
├── tests/
│   ├── unit/                        Module logic, pure functions
│   ├── integration/                 API + database + service boundaries
│   └── end-to-end/                  Full user journeys (later stage)
│
└── .github/
    └── workflows/                   Placeholder: CI files arrive with Stage 1
```

Empty folders hold a `.gitkeep` file so git keeps them. Each folder has a `README.md`
that states its responsibility and its current state.

---

## 2. The five layers

| Layer | Location | Owns | Must not |
|---|---|---|---|
| Presentation | `apps/web` | Pages, components, layout, design tokens | Hold business rules, query the database, call AI providers |
| API | `apps/web/app/api` (later) | Request parsing, auth check, response shape | Contain domain rules |
| Domain / modules | `modules/*` | All paper rules, scoring, study logic | Touch React, or talk to a provider directly |
| Services | `services/*` | Auth, database, storage, OCR, AI, jobs | Decide what a paper means |
| Shared | `shared/*` | Types, schemas, helpers, constants | Import from any other layer |

Dependency direction:

```
apps/web  ──►  modules  ──►  services  ──►  outside world
    │             │             │
    └─────────────┴─────────────┴──►  shared  (never reversed)
```

`shared` never imports `modules`, `services` or `apps`. `modules` never import `apps`.
A module may call a service. A service never calls a module.

Diagram: [docs/architecture/layers.md](docs/architecture/layers.md).

---

## 3. Paper separation

Three independent paper modules sit under `modules/papers/`:

- `paper-1` — full structure, future development focus.
- `paper-2` — structure and documentation only.
- `paper-3` — structure and documentation only.

Rules:

1. A module under `modules/papers/<paper>/` may import shared modules and services.
2. A shared module must **not** import a paper module. Shared code takes paper
   configuration as input.
3. One paper must never import another paper's code. If two papers need the same
   behaviour, that behaviour moves to a shared module.
4. Paper differences live in configuration, not in `if (paper === 1)` branches spread
   through shared code.
5. Paper II and Paper III rules, syllabus and patterns are **not invented here**. They
   arrive later from verified official PSC sources.

Details: [docs/examination/paper-separation.md](docs/examination/paper-separation.md).

---

## 4. Shared capability map

| Capability | Shared module | Used by |
|---|---|---|
| Question model and validation | `modules/question-bank` | All papers |
| Practice and scoring | `modules/mcq-engine` | All papers |
| OMR marking | `modules/omr-engine` | All papers |
| PDF to notes | `modules/notes-intelligence` | All papers |
| Current affairs | `modules/current-affairs` | All papers |
| Assistant behaviour | `modules/ai-assistant` | All papers |
| Progress and weak areas | `modules/progress-analytics` | All papers |
| Reminders and digests | `modules/notifications` | All papers |

Paper modules hold only what differs: syllabus, paper-specific question handling,
paper-specific study workflows and paper-specific exam simulation settings.

---

## 5. Frontend and backend contract

- The frontend talks to the backend **only** through documented API endpoints.
- Every endpoint has a request and response schema in `shared/schemas`.
- Both sides import those schemas. This keeps one source of truth.
- No frontend component imports `services/*` or database code.
- A full UI redesign must only change `apps/web`. The contract stays the same.
- Supabase is reached only from server code through `services/database`.

Details: [docs/api/README.md](docs/api/README.md).

---

## 6. AI provider integration

- One interface, many adapters: `services/ai`.
- Each provider gets one file in `services/ai/providers/`.
- Adding a provider must not change module code.
- Provider choice is configuration, with a fallback order.
- Gemini is the intended real-time voice provider. Other compatible providers
  (OpenRouter, NVIDIA NIM, Groq) are adapters for later.
- No keys are committed. Keys come from environment variables only.

Details: [docs/architecture/ai-providers.md](docs/architecture/ai-providers.md).

---

## 7. Database and migrations

- Schema is **not** designed at this stage. Only the policy is defined.
- Migrations are forward-only SQL files in `supabase/migrations`, named with a
  sortable timestamp prefix.
- No migration is edited after it is applied. A fix is a new migration.
- `supabase/seed` holds fixtures for local testing only. No fake examination data,
  no invented syllabus.
- Paper-specific tables carry a `paper_id` foreign key, so all three papers share
  one schema shape.

Details: [docs/database/README.md](docs/database/README.md).

---

## 8. Broken rules and how to fix them

| Smell | Fix |
|---|---|
| `if (paperId === 1)` in shared code | Move the difference into paper configuration |
| A React component scoring an answer | Move scoring to `modules/mcq-engine` |
| A module calling `fetch` to an AI provider | Call the `services/ai` interface |
| Two papers with copied question logic | Move it to `modules/question-bank` |
| A migration edited after release | Add a new migration |
