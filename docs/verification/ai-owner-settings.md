# AI owner settings — verification record

Date: 2026-12-14. Feature: owner saves Gemini (OpenAI-compatible) settings on the
website Settings page; the server reads them from the database. No Vercel secret
and no new deploy are needed after the save.

## What was built

- Migration `20261221000000_create_ai_owner_settings.sql`: table
  `public.ai_owner_settings` (user_id PK, base_url, model, api_key, timestamps),
  https + length checks, RLS on with select/insert/update policies requiring
  `user_id = auth.uid()` and `is_app_owner()`, no grant to `anon`, no delete
  grant to `authenticated`, plus `get_ai_owner_settings_for_server()`.
- `services/database/ai-settings-repository.ts`: get/save/delete for the owner row.
- `modules/ai-settings/resolve.ts`: saved row wins over env for
  `AI_PROVIDER` / `AI_OPENAI_BASE_URL` / `AI_OPENAI_API_KEY` / `AI_OPENAI_MODEL`;
  no row = env unchanged.
- Settings page: owner-only “AI provider (owner only)” section with
  `AiProviderForm` (password field, never pre-filled). Server action
  `saveAiProviderAction` checks `is_app_owner()` again on every save.
- Router wiring: AI chat, AI status, draft questions, news enrichment and the
  `/ai` page status use `createOwnerAwareAiRouter`.

## Checks run

- `npm run typecheck` — exit 0.
- `npm run lint` — exit 0.
- Targeted tests via the web workspace vitest config:
  `tests/unit/ai/ai-owner-settings.test.ts` (9 tests),
  `tests/unit/ai/router.test.ts`, `tests/unit/ai/shared-rate-limit.test.ts`,
  plus the full `tests/unit/ai` + `tests/unit/current-affairs` suites — all passed.
- Migration applied to project `tgbmlffathagthldwzrq` with
  `supabase db push --yes`. `migration list` shows 12/12 local = remote
  (2016…20261221 all present).
- Live REST probe with the publishable (anon) key: HTTP 401, code `42501`,
  “permission denied for table ai_owner_settings”. Service-role read returned
  `[]` (no row saved yet). No key value was printed.

## Limits and caveats

- The key is stored in plain text in the project database. RLS + no API surface
  is the protection. It is not encrypted. See
  [../architecture/ai-providers.md](../architecture/ai-providers.md).
- Only the owner account can use a saved key. Other signed-in users fall back
  to env configuration (off in production unless env secrets exist).
- The Gemini key pasted in chat on 2026-12-14 was **not** used. It is exposed
  in chat history. The owner must delete it in Google AI Studio and make a new
  key, then paste the new key only into the Settings form.
- No live Gemini call was made in this session (no rotated key available).
  The openai-compatible adapter path is covered by unit tests with fakes.
- The signed-in Settings page was not viewed in a browser (Freebuff preview
  cannot complete sign-in). Verified by typecheck, lint, tests and build only.
