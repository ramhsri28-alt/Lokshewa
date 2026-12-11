# services/ai/providers

**State** Empty. One file per provider, created only when that provider is used.

| File (planned) | Provider | Intended use |
|---|---|---|
| `gemini.ts` | Google Gemini | Real-time voice, text |
| `openrouter.ts` | OpenRouter | Wide model choice, fallback |
| `nvidia-nim.ts` | NVIDIA NIM | Hosted models, optional |
| `groq.ts` | Groq | Fast text, fallback |

## Rules for an adapter

1. Implement the interface in [../README.md](../README.md). Do not change it for one vendor.
2. Read the key from an environment variable. Never hardcode or log it.
3. Map every vendor error to a normalised `errorKind`.
4. Normalise usage numbers so cost can be estimated across providers.
5. Keep vendor-only features inside this file, or leave them out.
6. Add a fake-based test. No live call in a test.
7. Record the free-tier limit in `docs/deployment/free-tier.md` with the date checked.

## Note

These files do not exist yet. Creating them is Stage 6 work, and only for a provider that
is actually going to be used.
