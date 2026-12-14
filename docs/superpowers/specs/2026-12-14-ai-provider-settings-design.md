# AI provider settings in Settings — short design

**Intent.** The owner wants to type a Gemini API key on the website Settings page and have
the AI work at once. No Vercel dashboard work after that. This is the user-approved Way A.

**Approach chosen: save to the database, owner-only.**
- Table `public.ai_owner_settings`, one row: `user_id` (owner), `base_url`, `model`, `api_key`, timestamps.
- Row Level Security: select/insert/update only when `user_id = auth.uid()` **and**
  `public.is_app_owner()`. Anon gets nothing. No delete grant for `authenticated`.
- The `authenticated` role can read its own row only through RLS. The value is still a
  secret: no API route returns it. Server code reads it on the server only.
- A security-definer function `public.get_ai_owner_settings_for_server()` returns null unless
  the caller is the owner. It exists so the server path is auditable, not implied.

**Fallback.** `createRequestAiRouter` / router factory gains an overload that accepts a
resolved env source. `modules/ai-settings/resolve.ts` builds a source: owner-row values win
for `AI_OPENAI_BASE_URL`, `AI_OPENAI_API_KEY`, `AI_OPENAI_MODEL`; env values are used when
no row exists. No row = old behaviour (mock in dev, off in production).

**Who can use a saved key.** Only the owner account, because RLS refuses the row to others.
News enrichment is already owner-only. AI chat remains signed-in for env-configured
providers; with a DB key only the owner gets a working provider. `describe()` never leaks
base URL or key.

**Limits.** No encryption column-level: pgcrypto/Vault is not assumed available in this
project, and claiming it would be a lie. The protection is RLS + no API surface + server-only
reads. This is stated in the UI text ("stored in this project's database, owner account only").
Storing a key in chat is never done; the leaked chat key must be deleted by the user in
Google AI Studio and rotated.

**Files.** Migration 12; `services/database/ai-settings-repository.ts`;
`modules/ai-settings/resolve.ts`; Settings section + action + form; router overload;
docs; tests (migration shape, resolve precedence, repository owner rule, secret never in describe).
