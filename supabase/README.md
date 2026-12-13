# supabase

**State** Eight migrations and thirty-seven tables exist as SQL. No project is linked and no
credential is stored here.

| Folder | Holds | State |
|---|---|---|
| `migrations/` | Forward-only SQL migrations | 8 files |
| `seed/` | Local test fixtures only | Empty |

Apply them to a new, empty project only. Procedure:
[../docs/setup/supabase-setup.md](../docs/setup/supabase-setup.md).

**Never point this repository at the project `erslwtzhdvvtpwjivqny`.** That project
belongs to another application.

## Migrations

| File | Adds |
|---|---|
| `20261211000000_create_profiles.sql` | `profiles`, RLS, `set_updated_at()`, new-user trigger |
| `20261211000100_create_user_preferences.sql` | `user_preferences`, RLS, per-profile defaults |
| `20261212000000_create_examination_foundation.sql` | examinations, papers, syllabus, subjects, chapters, topics, configurations, attempts; one examination row and three paper rows |
| `20261213000000_create_document_library.sql` | documents, pages, sections, chapters, study notes; RLS; private `documents` bucket |
| `20261214000000_create_question_bank.sql` | questions, options, versions, answer keys, sources, tags, reviews, practice results; secure functions |
| `20261215000000_create_omr_examination_tables.sql` | OMR sheets, scans, detections, corrections; select and insert only |
| `20261216000000_create_ai_study_companion.sql` | AI conversations, messages, citations, memories, generated questions, content chunks; RLS |
| `20261217000000_create_ai_rate_limits.sql` | `ai_rate_limits` counter, `consume_ai_rate_limit()`, `purge_ai_rate_limits()` (service_role only) |

Apply them by hand in the Supabase SQL Editor, in name order. Checks:
[../docs/setup/migrations.md](../docs/setup/migrations.md).

## Rules

- No key is stored anywhere in this repository.
- One application, one Supabase project.
- A migration is never edited after it is applied. Add a new one.
- A new table enables row-level security in the same file that creates it.
- Seed data never contains fake examination content or invented syllabus.
- Local rebuild must work from `migrations/` alone.
- Policy: [../docs/database/README.md](../docs/database/README.md).

## Not created yet

Edge functions, cron jobs and a Supabase CLI config. They arrive with the stages that
need them.
