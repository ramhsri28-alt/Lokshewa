# services/ai/providers

**State** Three adapters exist. Gemini, OpenRouter, NVIDIA NIM and Groq are not written;
they are not needed while a free-first provider works.

| File | Provider | Key needed | Notes |
|---|---|---|---|
| `mock.ts` | Local test provider | No | Deterministic. Refused in production unless `AI_ALLOW_MOCK=true`. |
| `ollama.ts` | Ollama | No by default | `POST /api/chat`. Needs an address the server can reach; a laptop is not reachable from a deployed site. |
| `openai-compatible.ts` | Any compatible server | Yes | `POST /chat/completions`. Works with llama.cpp, vLLM, LocalAI and permitted hosted endpoints. |

## Rules for an adapter

1. Implement `AiProvider` from `../provider.ts`. Do not change it for one vendor.
2. Read a key from an environment variable. Never hardcode, return or log it.
3. Map every vendor failure to an `AiErrorKind`.
4. Normalise usage counts so cost can be compared.
5. Keep vendor-only features inside the adapter file.
6. Add a fake-based test. No live call in a test.
7. Record a free-tier limit in `docs/deployment/free-tier.md` with the date checked.

## Mock rule

The mock provider is a pipeline fixture. It is never presented as real AI output: the router
marks it `isMock`, the chat service adds a warning, and the UI shows a "test answer" label.
