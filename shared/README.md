# shared

A leaf layer. Everything may import it. It imports nothing from this repository.

| Folder | Holds | Rule |
|---|---|---|
| `types/` | Domain types: `Paper`, `Topic`, `Question`, `Attempt` | No vendor types, no classes with logic |
| `schemas/` | Validation schemas for request and response bodies | One schema used by both sides |
| `utilities/` | Small pure helpers: dates, ids, formatting of numbers | No I/O, no network, no database |
| `constants/` | Enumerations, limits, stable names | No official exam rule values — those are configuration |

## Rules

1. Nothing here reads the environment or calls a network.
2. A type or schema that names a vendor belongs in `services/`.
3. No official count, time or mark is a constant. Those live in the database, per paper.
4. A helper goes here only when two layers need the same one.
5. Add a test beside a non-trivial utility.

## Why constants are not exam rules

If a number like "question count" lived here, every paper would share it and a change
would need a code release. It is data in `paper_configs`, with a source and a date.
