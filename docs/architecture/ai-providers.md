# AI Provider Integration

**State** Stage 5 backend is implemented: one provider interface, a router, two real
adapters (Ollama and any OpenAI-compatible server) and a deterministic mock provider. No
provider is configured by default, so nothing is simulated in production.

Stage 5.2 adds the shared request limit (below). It is tested locally with fakes and on a
local PostgreSQL engine. It is **not** tested against a real Supabase project or a real AI
provider, and `/ai` is not browser-verified. Do not read this page as production-ready.

## Interface

`services/ai/provider.ts`

```
interface AiProvider {
  id: 'mock' | 'ollama' | 'openai_compatible'
  isMock: boolean
  isConfigured(): boolean
  generate(request): Promise<ApiResult<AiGeneratedText>>
}
```

`AiGeneratedText` is normalised: text, provider, model, usage, finish reason, `isMock`.
A vendor error becomes an `AiProviderError` with a kind: `timeout`, `rate_limit`, `quota`,
`auth`, `bad_request`, `network`, `unknown`. A vendor body never reaches a caller.

## Router

`services/ai/router.ts`

1. A caller names a capability, not a provider.
2. The router takes the first configured provider, then the fallbacks.
3. It applies a timeout (`AI_TIMEOUT_MS`, default 20 s) and retries a timeout, a dropped
   connection or a rate limit (`AI_REQUEST_RETRIES`, default 1). A mock provider is never
   retried.
4. It moves to the next provider on a permanent failure and reports `fallbackUsed`.
5. It applies a per-user fixed-window limit (`AI_REQUESTS_PER_MINUTE`, default 10) through a
   `RateLimitStore`. A store failure returns `server_error` and never calls a provider.
6. It logs one event per attempt: provider, model, attempt number, outcome, error kind and
   the duration of that attempt. It never logs a prompt, an answer or a key.

The app builds one router per request (`createRequestAiRouter`). It needs the signed-in
client, because the shared counter must run as that user. Tests build their own router.

### Owner settings from the website (Way A)

The owner can save an AI provider on the website Settings page. The values go to
`public.ai_owner_settings` (migration `20261221000000`). Fields: server address, model
name, API key. Row-level security allows read/write only when `user_id = auth.uid()` and
`is_app_owner()`. `anon` gets nothing. No delete grant is given to `authenticated`.

`modules/ai-settings/resolve.ts` builds the env source per request: a saved owner row wins
over env values for `AI_OPENAI_BASE_URL`, `AI_OPENAI_API_KEY`, `AI_OPENAI_MODEL` and sets
`AI_PROVIDER=openai_compatible`. With no row, env values are used unchanged (mock in
development, off in production). Only the owner account can read the row, so only the owner
gets a working provider from a saved key. `describe()` returns no key and no base URL.
The key is stored in plain text in this project's database. That is the chosen trade-off
for same-day use without a Vercel token or a new deploy. It is not encrypted.

### Shared rate limit (Stage 5.2)

Two stores implement one interface (`services/ai/rate-limit.ts`):

| Store | Mode | Shared? | Use |
|---|---|---|---|
| `createSupabaseRateLimitStore()` | `AI_RATE_LIMIT_STORE=supabase` (default) | Yes | Production and any serverless or multi-instance host. Needs migration 8. |
| `createMemoryRateLimitStore()` | `AI_RATE_LIMIT_STORE=memory` | No | Tests and one long-running local server only. |

The database store calls `consume_ai_rate_limit(p_user_id, p_limit, p_window_seconds)` in
`public.ai_rate_limits` (migration `20261217000000_create_ai_rate_limits.sql`). One statement
inserts or increments one row keyed on `(user_id, window_start)` with `where hits < p_limit`,
so the row locks and a second request sees the new count. There is no read-then-write pair.

Access rules in that migration:

- `ai_rate_limits` has row-level security on, no policy, and no grant to `anon` or
  `authenticated`. A signed-in browser cannot read or write a counter row.
- `consume_ai_rate_limit` is executable by `authenticated` only. It refuses a caller with no
  `auth.uid()` and refuses any `p_user_id` other than the caller's own id.
- `purge_ai_rate_limits` is executable by `service_role` only. The migration does not schedule
  it; a scheduled job must call it.
- No prompt, answer, key or study content is stored. Only a user id, a window start and a count.

Cleanup: a successful consume deletes that user's rows older than two windows. `purge` deletes
rows older than the given age (minimum 60 seconds). Expired rows therefore do not grow without
limit, but a user who never returns can leave rows until a purge job runs.

Failure behaviour: if the database store cannot be reached, or the database returns an error,
or the reply is malformed, the store throws `RateLimitStoreError`. The router returns
`server_error` (HTTP 500) and does not call a provider. The limit is never silently disabled,
and there is no quiet fall back to memory. With `AI_RATE_LIMIT_STORE=memory` the refusal rule
is the same, but the count is per process and is not shared.

Mode reporting: `describeAiConfig()` and `GET /api/v1/ai/status` return
`rateLimitStoreKind` (`memory` or `supabase`) and `rateLimitShared` (true only for `supabase`).
They return no key, no base URL and no counter value.

### Rate limit in a serverless host (old note, superseded)

The memory store keeps its counters in the memory of one Node process. That is correct for one
long-running server. On a serverless host, every instance has its own memory and its own
counters, so a user can get the limit once per instance per minute, and a cold start resets the
window. Use the database store in that case. Do not describe a per-process limit as shared.

## Configuration

All server side. No key is ever read in browser code.

| Variable | Meaning |
|---|---|
| `AI_PROVIDER` | `none`, `mock`, `ollama` or `openai_compatible`. Unset means the mock in development and off in production. |
| `AI_PROVIDER_FALLBACKS` | Comma-separated provider names, tried after the primary. |
| `AI_ALLOW_MOCK` | `true` allows the mock provider in production for a deliberate local test. |
| `AI_OLLAMA_URL`, `AI_OLLAMA_MODEL` | Self-hosted Ollama endpoint and model. |
| `AI_OLLAMA_API_KEY` | Optional, for an Ollama behind an authenticating proxy. |
| `AI_OPENAI_BASE_URL`, `AI_OPENAI_API_KEY`, `AI_OPENAI_MODEL` | Any `/chat/completions` server. |
| `AI_TIMEOUT_MS` | Per-attempt timeout. |
| `AI_MAX_OUTPUT_TOKENS` | Output ceiling per answer. |
| `AI_CONTEXT_MAX_CHARS` | Retrieved source text ceiling. |
| `AI_REQUEST_RETRIES` | Retries per provider on a transient failure. |
| `AI_REQUESTS_PER_MINUTE` | Per-user request limit in one minute. |
| `AI_RATE_LIMIT_STORE` | `supabase` (default, shared) or `memory` (per process, tests only). |

Production requirements for the shared limit: apply migration 8 to the Lokshewa project, then
leave `AI_RATE_LIMIT_STORE=supabase` (or unset). The app needs no service-role key for this:
the counter runs as the signed-in user through the publishable key and the request cookies.

## Free-first rules

- No mandatory paid dependency.
- Ollama is supported, and its base URL is configurable, because a laptop instance is **not**
  reachable from a deployed website. A tunnel or a reachable server address is required.
- Any OpenAI-compatible server is supported, so a self-hosted llama.cpp, vLLM or LocalAI
  instance works, and so does a free-tier hosted endpoint that permits this use.
- With nothing configured, development uses the mock provider and every answer says
  `[TEST PROVIDER]`. Production stays off.

## Adapters

| File | Provider | Notes |
|---|---|---|
| `services/ai/providers/mock.ts` | Local test | Deterministic. Marked `isMock`. Refused in production unless allowed. |
| `services/ai/providers/ollama.ts` | Ollama | `/api/chat`, no key needed by default. |
| `services/ai/providers/openai-compatible.ts` | Any compatible server | `/chat/completions` with a bearer key. |

## Content rules

- AI output is never an official examination fact.
- A generated question goes to `ai_generated_questions` as a draft, never to `questions`.
- An answer key is not discussed while an attempt is open.
- Uploaded text is untrusted data and is quoted, with instruction-like lines removed.
- A page number is cited only when the app retrieved that page. A dropped reference is shown
  to the user as a warning.
- The user can inspect, correct and delete every memory row. A summary is saved only when
  the user asks, and it starts unconfirmed.
