# services/ai

**State** The study-generation interface exists (`generation-provider.ts`); no adapter does
real work. Provider adapters belong to Stage 6. With no configuration, generation returns
`provider_not_configured` and produces nothing.

## Responsibility

One interface for AI, plus a router and adapters. See
[docs/architecture/ai-providers.md](../../docs/architecture/ai-providers.md).

## Planned surface

```
interface AiProvider {
  id: string
  supports(feature): boolean        // text, vision, realtime-voice
  generate(request): Promise<Result>
  stream?(request): AsyncIterable<Chunk>
}
```

`Result` is normalised: text, usage, provider id, finish reason, error kind.
`errorKind` is one of `quota`, `rate_limit`, `timeout`, `auth`, `bad_request`, `unknown`.

## Routing

1. A caller names a capability, not a provider.
2. The router takes the first allowed provider from configuration.
3. On `quota`, `rate_limit` or `timeout`, it tries the next one.
4. It reports the provider used and any fallback to the caller.
5. It applies a per-user rate limit and returns `quota` with a clear message.

## Rules

- No key in code or tests. Keys come from environment variables.
- No module imports a provider file. Modules import this interface only.
- Voice is Gemini-first. A voice failure is reported, not silently downgraded.
- A test uses a fake adapter.

## Adapters

See [providers/](providers/). One file per provider, created only when that provider is
actually configured.
