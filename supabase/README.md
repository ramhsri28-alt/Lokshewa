# supabase

**No project, no credentials and no schema exist yet.**

| Folder | Holds | State |
|---|---|---|
| `migrations/` | Forward-only SQL migrations | Empty |
| `seed/` | Local test fixtures only | Empty |

## Rules

- No Supabase project is created at this stage. No key is stored anywhere.
- The first migration arrives in Stage 1 and creates `profiles` only.
- A migration is never edited after it is applied. Add a new one.
- Seed data never contains fake examination content or invented syllabus.
- Local rebuild must work from `migrations/` alone.
- Policy: [../docs/database/README.md](../docs/database/README.md).

## Planned first migration

```
20260101000000_create_profiles.sql
  profiles(id uuid primary key references auth.users, display_name text,
           created_at timestamptz default now())
  enable row level security; owner-only select and update
```
