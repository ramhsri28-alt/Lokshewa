# AI Provider Integration

## Interface (to be written in Stage 6)

Every adapter implements the same small surface:

```
interface AiProvider {
  id: string
  supports(feature): boolean      // text, vision, realtime-voice
  generate(request): Promise<Result>
  stream?(request): AsyncIterable<Chunk>
}
```

`Result` is a normalised shape: text, usage, provider id, finish reason, error kind.
Modules never see a vendor payload.

## Adapters

```
services/ai/
├── README.md          the interface and the routing rules
├── router.ts          pick a provider, apply fallback (Stage 6)
└── providers/
    ├── gemini.ts      real-time voice and text
    ├── openrouter.ts  wide model choice
    ├── nvidia-nim.ts  hosted models
    └── groq.ts        fast inference
```

Files are created in Stage 6. The folder exists now so the place is reserved.

## Routing rules

1. A request names a **capability**, not a provider.
2. The router picks the first allowed provider from configuration.
3. On quota, rate limit or timeout, the router tries the next provider.
4. Every fallback is logged and shown to the user as a degraded mode, never hidden.
5. Voice is Gemini-first. If it fails, the assistant says voice is unavailable; it does
   not silently switch to text mid-session.

## Rules

- Keys come from environment variables. No key in code, tests or commits.
- A test uses a fake adapter. No live call in a test.
- Prompts live next to the module that needs them (`modules/ai-assistant`), not in the adapter.
- The adapter does not decide study policy.
- Free-tier quotas are documented in [../deployment/free-tier.md](../deployment/free-tier.md)
  and must be checked when a provider is added.

## Content limits

- AI output is never treated as an official examination fact.
- Generated questions are saved as `draft` and need validation before practice.
- The user can reset the personal AI memory at any time.
