# Database

**State** Stage 1: two tables exist as SQL migrations. Nothing is applied automatically and
no remote project is linked from this repository.

## Tables now

| Table | Columns | Owner |
|---|---|---|
| `public.profiles` | `id` (uuid, PK, → `auth.users.id`), `display_name`, `created_at`, `updated_at` | One row per user |
| `public.user_preferences` | `user_id` (uuid, PK, → `profiles.id`), `preferred_language`, `timezone`, `created_at`, `updated_at` | One row per user |

Defaults: `preferred_language = 'ne'` (Nepali), `timezone = 'Asia/Kathmandu'`.
Allowed languages: `ne`, `en` (a check constraint). Time zone length is bounded; the app
validates the IANA name with `Intl`.

Both tables are created by triggers: a new `auth.users` row makes a profile, and a new
profile makes a preferences row.

## Security

- Row-level security is on for both tables.
- Policies allow `select` and `update` only when `id = auth.uid()` (or
  `user_id = auth.uid()`).
- `anon` has no permission at all: the grant is revoked.
- There is no insert or delete policy. The app cannot create or remove rows; the triggers
  do the creation, and account deletion cascades from `auth.users`.
- Security-definer trigger functions use `set search_path = ''` and are not callable by
  app roles.

Details: [../security/README.md](../security/README.md).

## Policy

- Schema changes are SQL migrations in `supabase/migrations`.
- Migration names: `YYYYMMDDHHMMSS_short_description.sql`. The prefix sorts.
- Forward only: an applied migration is never edited. Fix it with a new migration.
- Local rebuilds must work from migrations alone, on an empty database.
- Seed files in `supabase/seed` are for local tests only. Never fake exam data.
- Every table has row-level security enabled in the file that creates it.
- The database is reached only through `services/database`. No component, no module.

Procedure: [../setup/migrations.md](../setup/migrations.md).

## Planned shape (later stages, not created)

| Stage | Tables |
|---|---|
| 2 | `papers`, `paper_configs`, `subjects`, `topics`, `subtopics`, `syllabus_sources` |
| 3 | `documents`, `document_chunks`, `notes` |
| 4 | `questions`, `question_options`, `question_topics`, `practice_sessions`, `practice_attempts` |
| 5 | `exam_sessions`, `omr_sheets`, `omr_marks`, `exam_results` |
| 6 | `ai_conversations`, `ai_messages`, `ai_memory_entries` |
| 7 | `affairs_items`, `affairs_sources`, `affairs_tags` |
| 8 | `topic_stats`, `revision_queue` |
| 9 | `notification_prefs`, `job_runs` |

Notes on the shape:

- `papers` rows exist for all three papers from Stage 2. Only Paper I has a filled
  `paper_configs` record. Paper II and Paper III rows stay unconfigured until verified.
- Question and exam tables reference `paper_id`, so no table is paper-specific.
- Official rules (count, time, marking) are **data**, never code constants.

## Data rules

- Store a source reference for every official fact: source name, URL, date checked.
- Store the minimum personal data. No national ID, no documents beyond study material.
- Uploaded PDFs have a retention rule, decided in Stage 3 (open question Q12).
- Deleting a user's data must delete their files too.
- Backups: the free plan has none. Read [../setup/backups.md](../setup/backups.md).
