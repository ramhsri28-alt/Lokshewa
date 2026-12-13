# services/ai

**State** Implemented in Stage 5. One provider interface, a router, two real adapters and a
deterministic mock provider. Notes generation still uses `generation-provider.ts` and stays
unconfigured until an adapter is written for it.

## Responsibility

The only place that talks to an AI provider. Modules call the router; they never see a
vendor payload, a key or a vendor error body.

## Files

| File | Purpose |
|---|---|
| `provider.ts` | `AiProvider`, `AiGenerateRequest`, `AiProviderError`, kind mapping. |
| `config.ts` | Reads the server environment, validates it, describes it without a key. |
| `router.ts` | Timeout, retry, fallback, per-user rate limit, safe logging. |
| `providers/mock.ts` | Deterministic local test provider, marked `isMock`. |
| `providers/ollama.ts` | Self-hosted Ollama adapter. |
| `providers/openai-compatible.ts` | Any `/chat/completions` server. |
| `generation-provider.ts` | Stage 2 note-generation interface. Unchanged. |

## Rules

- No key in code, tests or logs. Keys come from server environment variables.
- No module imports a provider file. Modules import `router.ts` only.
- A mock answer is always labelled a test answer and is refused in production unless
  `AI_ALLOW_MOCK=true` is set on purpose.
- Every error is normalised to an `AiErrorKind`. A vendor body is never copied.
- A test uses a fake adapter. No live call in a test.

Providers: [providers/](providers/). Configuration and comparison:
[docs/architecture/ai-providers.md](../../docs/architecture/ai-providers.md).
