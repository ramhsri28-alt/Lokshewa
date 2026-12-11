# ADR 0005 — Forward-only migrations, no schema yet

**Status** Accepted

## Context

The database schema depends on decisions not yet made: paper configuration, question
model, OMR format, retention policy. Designing tables now would create rework.

## Decision

- Do not design or create tables at this stage.
- Migrations will live in `supabase/migrations` as forward-only SQL files with a sortable
  timestamp prefix.
- An applied migration is never edited. A fix is a new migration.
- Seed data is for local testing only, never fake examination data.
- Paper-specific tables carry a `paper_id` key so all three papers share one schema shape.

## Consequences

- The first real schema arrives in Stage 1 (users and profiles only), then grows per stage.
- Every migration needs a note in `docs/database`.
- Destructive changes need a two-step migration: add, backfill, then remove.
- Local database rebuilds must be possible from migrations alone.
