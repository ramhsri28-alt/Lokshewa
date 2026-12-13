# AI Provider Integration

**State** Stage 5 backend is implemented: one provider interface, a router, two real
adapters (Ollama and any OpenAI-compatible server) and a deterministic mock provider. No
provider is configured by default, so nothing is simulated in production.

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
   `RateLimitStore`. This is best effort, not a security control.
6. It logs one event per attempt: provider, model, attempt number, outcome, error kind and
   the duration of that attempt. It never logs a prompt, an answer or a key.

The app keeps one router per server process (`getSharedAiRouter()`), so the limit is shared
across the requests of that process. Tests build their own router.

### Rate limit in a serverless host

The default store (`createMemoryRateLimitStore`) keeps its counters in the memory of one
Node process. That is correct for one long-running server. On a serverless host, every
instance has its own memory and its own counters, so a user can get the limit once per
instance per minute, and a cold start resets the window. The limit is then weaker than the
configured number, and it is never a security control.

The store is an injected interface, so a shared counter needs no router change:

```ts
interface RateLimitStore {
  consume(key, { limit, windowMs }): RateLimitDecision | Promise<RateLimitDecision>
}
// { allowed, remaining, resetAt }

createAiRouter(config, { rateLimitStore: mySharedStore })
```

A correct shared store needs a shared service, for example a Postgres table with one row per
user and window, or a Redis counter. No such service is connected, so the deployed limit is
not yet verified. Do not describe the per-process limit as a security control.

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
| `AI_REQUESTS_PER_MINUTE` | Per-user request limit in one process. |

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
