# Stage 4 and Stage 5 — operational verification record

Recorded 2026-12-13 against the dedicated Lokshewa Supabase project
(`tgbmlffathagthldwzrq`) and the local development server. This file separates
**implemented**, **locally tested**, **tested against real Supabase**,
**browser verified** and **hardware verified** — a stage is not marked
complete merely because its code exists or unit tests pass.

## Status matrix

| Area | Implemented | Locally tested | Real Supabase | Browser verified | Hardware verified |
|---|---|---|---|---|---|
| Auth (sign-in, redirect, profile isolation) | Yes | Yes | Yes — two temporary accounts, each saw only its own `profiles` row | Partly — signed-out `/ai` redirects to `/login?next=%2Fai`; signed-in submit blocked by preview proxy (see below) | n/a |
| Stage 4 digital OMR | Yes | Yes | Yes — start 201, save/change answers, submit 200, idempotent re-submit, cross-user 404 | API only (preview sign-in blocked) | n/a |
| Stage 4 printed OMR + scan | Yes | Yes | Yes — PDF 200 `%PDF-`, synthetic scan upload 200, detections, correction, evaluate, idempotent re-evaluate, post-evaluate correction 409, cross-user 404 | API only | **No** — no physical printer or camera; deterministic synthetic scans only |
| Camera capture affordance | Yes — file input `capture="environment"` + `Permissions-Policy: camera=(self)` | Header verified live | n/a | Not with real hardware | **No** — pending a real device |
| Stage 5 AI (chat, conversations, memories) | Yes | Yes | Yes — with the explicit local mock provider: chat 200 (labelled test answer), conversation create/list/get/continue/delete, memory create/edit/confirm/delete, cross-user 404s | Blocking noted below | n/a |
| Stage 5 answer-key guard | Yes | Yes | Yes — during an open attempt, asking for the answer key or the correct option returns 403 before any provider call | API | n/a |
| Live AI provider | Code ready (Ollama / OpenAI-compatible adapters) | Mock-tested | **BLOCKED** — no `AI_*` secret is configured | — | — |
| Shared DB rate limiter (Stage 5.2) | Yes | Yes | Yes — 2 allowed, 3rd blocked, per-user counters separate, spoofed user id 403 | API | n/a |

## Defects found and fixed in this round

1. **Attempt start froze `started_at` (23514).** The immutability trigger froze
   `started_at`, so setting it in a later UPDATE (`draft → in_progress`) was
   rejected. `startedAt` is now set at INSERT in the practice and examination
   repositories.
2. **Submitted → evaluated transition blocked (23514).** The same trigger
   blocked the one permitted close. Migration
   `20261218000000_fix_attempt_evaluation_transition.sql` redefines
   `enforce_attempt_immutability()` to allow exactly that transition while
   keeping owner, paper, configuration, snapshot, `started_at`,
   `time_limit_seconds` and `submitted_at` frozen and evaluated rows read-only.
3. **Printed correction options hardcoded 1–6.** The workspace now derives the
   options from the frozen question's `optionCount` (server-exposed per row).
   An out-of-range correction (option 7 on a 4-option question) is rejected
   with 400.
4. **Detection confidence overflow (22003).** Clear readings report confidence
   exactly `1`, which does not fit `numeric(3,3)`; every real scan upload
   failed with 500. `insertOmrDetections` now clamps confidence to
   `[0, 0.999]` at the repository boundary.
5. **Camera blocked by header.** `Permissions-Policy: camera=()` prevented any
   capture. It is now `camera=(self)` (microphone, geolocation and payment
   stay denied), and the scan file input uses `capture="environment"` so a
   phone can photograph the sheet. File upload remains the primary path.

## Browser verification limits (preview, not app defects)

- Signed-out `/ai` → 307 to `/login?next=%2Fai` (verified via curl).
- The Freebuff preview cannot complete sign-in: the forwarded host does not
  match the origin and the login POST fails with
  `Invalid Server Actions request`. Signed-in `/ai` and OMR pages at 375px
  and 1280px therefore remain **unverified in a browser**; the same flows were
  verified through the real API with real SSR session cookies against the
  real project. Re-verify in a normal browser before calling the UI done.

## Blocked — missing configuration

No `AI_*` variable is set in Freebuff Project Secrets, so a live provider was
not verified (and no paid provider was made mandatory). In a **non-production**
process with nothing configured the app uses the explicitly-labelled local mock
provider; in production the mock is refused and an unconfigured provider returns
`provider_not_configured` (503) with no fake answer. To enable a real provider,
set these in Freebuff **Settings → Project settings → Secrets** (never in chat,
never in the repo):

- Ollama: `AI_PROVIDER=ollama`, `AI_OLLAMA_URL`, `AI_OLLAMA_MODEL`
- OpenAI-compatible: `AI_PROVIDER=openai_compatible`, `AI_OPENAI_BASE_URL`,
  `AI_OPENAI_API_KEY`, `AI_OPENAI_MODEL`

## Storage

Documents use the private Supabase `documents` bucket through
`createSupabaseDocumentStorage` (owner-scoped paths, signed URLs issued only
after an ownership check). The external provider abstraction
(`services/storage/provider.ts`) remains unconfigured/memory-only. No external
provider (including Cloudflare R2) was selected, activated or migrated to —
that needs the owner's approval.

## Migrations

Nine migrations are applied to the dedicated project, in order; the ninth is
new in this round:

1. `20261211000000_create_profiles`
2. `20261211000100_create_user_preferences`
3. `20261212000000_create_examination_foundation`
4. `20261213000000_create_document_library`
5. `20261214000000_create_question_bank`
6. `20261215000000_create_omr_examination_tables`
7. `20261216000000_create_ai_study_companion`
8. `20261217000000_create_ai_rate_limits`
9. `20261218000000_fix_attempt_evaluation_transition` — new, forward-only

Remote schema after migration 9: 37 tables, RLS on for all 37, 95 `public`
policies, 3 `storage.objects` policies. `supabase db reset` was never run
remotely. The service-role-only `purge_ai_rate_limits()` remains unscheduled
and unexposed.

## Test data cleanup

Two temporary accounts were used for live verification and deleted afterwards
through the Supabase Admin API; their seeded questions, configuration,
attempts, sheets, scans, conversations and memories cascade with the user
rows. Cleanup counts are verified after deletion (see the session report).
