# supabase

**State** Two migrations exist. No project is linked and no credential is stored here.

| Folder | Holds | State |
|---|---|---|
| `migrations/` | Forward-only SQL migrations | 2 files |
| `seed/` | Local test fixtures only | Empty |

## Migrations

| File | Adds |
|---|---|
| `20261211000000_create_profiles.sql` | `profiles`, RLS, `set_updated_at()`, new-user trigger |
| `20261211000100_create_user_preferences.sql` | `user_preferences`, RLS, per-profile defaults |

Apply them by hand in the Supabase SQL Editor, in name order. Procedure and checks:
[../docs/setup/migrations.md](../docs/setup/migrations.md).

## Rules

- No key is stored anywhere in this repository.
- A migration is never edited after it is applied. Add a new one.
- A new table enables row-level security in the same file that creates it.
- Seed data never contains fake examination content or invented syllabus.
- Local rebuild must work from `migrations/` alone.
- Policy: [../docs/database/README.md](../docs/database/README.md).

## Not created yet

Storage buckets, edge functions, cron jobs and a Supabase CLI config. They arrive with the
stages that need them.
