# ADR 0002 — Three paper modules over one shared core

**Status** Accepted

## Context

The examination has three papers. Only Paper I is developed first. Adding Paper II and
Paper III later must not force a restructure, and shared features must not be copied
three times.

## Decision

- `modules/papers/paper-1`, `paper-2`, `paper-3` exist from day one.
- Shared capability lives in `modules/{question-bank,mcq-engine,omr-engine,
  notes-intelligence,current-affairs,ai-assistant,progress-analytics,notifications}`.
- Paper modules may use shared modules. Shared modules never import a paper module.
- Shared code receives paper configuration as input. It never branches on a paper id.
- Paper II and Paper III contain documentation and placeholders only.

## Consequences

- Paper-specific differences must be expressible as configuration. If they are not, the
  configuration model is wrong and must change first.
- A new paper is a new folder plus a configuration record, not a refactor.
- Some abstraction is written before a second paper proves it. Keep the abstractions small.
- No one may invent Paper II or Paper III rules to "complete" the structure.
