# ADR 0004 — One AI interface, many adapters

**Status** Accepted

## Context

The plan names Gemini for real-time voice, plus OpenRouter, NVIDIA NIM, Groq and other
compatible providers. Models, prices and free quotas change often. Locking module code to
one vendor would be expensive to undo.

## Decision

- `services/ai` defines one provider interface.
- Each vendor is one adapter in `services/ai/providers/`.
- A router selects a provider by capability and applies a fallback order.
- Provider choice is configuration.
- Keys come from environment variables only.

## Consequences

- Adding or removing a provider changes no module code.
- The interface must stay small. A vendor-only feature stays inside its adapter or is
  dropped.
- Fallback is visible to the user. Silent degradation is not allowed.
- Every adapter needs a fake-based test and a documented free-tier quota.
