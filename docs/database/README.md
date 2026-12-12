# Database

**State** Three migrations and eleven tables exist as SQL. Nothing is applied
automatically and no remote project is linked from this repository. The examination tables
are empty of syllabus content and configuration values.

## Tables now

| Table | Columns | Owner |
|---|---|---|
| `public.profiles` | `id` (uuid, PK, → `auth.users.id`), `display_name`, `created_at`, `updated_at` | One row per user |
| `public.user_preferences` | `user_id` (uuid, PK, → `profiles.id`), `preferred_language`, `timezone`, `created_at`, `updated_at` | One row per user |
| `public.examinations` | `id`, `code` (unique), `name`, `description`, `status`, timestamps | Reference data, one row |
| `public.papers` | `id`, `examination_id`, `code`, `name`, `position`, `status`, timestamps | Reference data, three rows |
| `public.syllabus_versions` | `id`, `paper_id`, `version_label`, dates, `source_reference`, `verification_status`, `approval_status`, `is_active`, `superseded_by_version_id`, timestamps | Reference data, empty |
| `public.subjects` | `id`, `paper_id`, `syllabus_version_id`, `title`, `position`, `status`, `source_reference` | Reference data, empty |
| `public.chapters` | `id`, `subject_id`, `title`, `position`, `status`, `source_reference` | Reference data, empty |
| `public.topics` | `id`, `chapter_id`, `title`, `position`, `status`, `source_reference` | Reference data, empty |
| `public.examination_configurations` | `id`, `paper_id`, `syllabus_version_id`, `version_label`, `status`, `is_active`, duration, counts, marks, penalty, passing marks, selection rules, randomisation, availability, review timestamps | Reference data, empty |
| `public.examination_attempts` | `id`, `user_id`, `paper_id`, `configuration_id`, `configuration_snapshot`, `status`, `started_at`, `submitted_at`, `evaluated_at`, `time_limit_seconds`, `score`, `max_score`, `result_reference` | One row per attempt |
| `public.examination_attempt_questions` | `id`, `attempt_id`, opaque `question_reference`, `position`, `question_type`, `option_count`, `selected_options`, `marked_for_review`, `is_answered`, `awarded_marks` | Rows of one attempt |

Defaults: `preferred_language = 'ne'` (Nepali), `timezone = 'Asia/Kathmandu'`.
Allowed languages: `ne`, `en` (a check constraint). Time zone length is bounded; the app
validates the IANA name with `Intl`.

Both tables are created by triggers: a new `auth.users` row makes a profile, and a new
profile makes a preferences row.

## Security

- Row-level security is on for every table.
- `profiles` and `user_preferences` allow `select` and `update` only when
  `id = auth.uid()` (or `user_id = auth.uid()`).
- Examination reference tables allow `select` to any signed-in user and no write. There is
  no administrator role yet, so no write policy exists.
- Attempts allow `select`, `insert` and `update` only when `user_id = auth.uid()`. There is
  no delete policy: history stays.
- Attempt answer rows inherit ownership from their attempt. No delete either.
- `anon` has no permission at all: the grant is revoked on every table.
- Security-definer trigger functions use `set search_path = ''` and are not callable by
  app roles. The immutability triggers are security invoker.

Details: [../examination/domain-model.md](../examination/domain-model.md),
[../security/README.md](../security/README.md).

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
| 2 | `documents`, `document_chunks`, `notes` |
| 3 | `questions`, `question_options`, `question_topics`, `practice_sessions`, `practice_attempts` |
| 4 | `omr_sheets`, `omr_marks`, `exam_results` |
| 5 | `ai_conversations`, `ai_messages`, `ai_memory_entries` |
| 6 | `affairs_items`, `affairs_sources`, `affairs_tags` |
| 7 | `topic_stats`, `revision_queue` |
| 8 | `notification_prefs`, `job_runs` |

Notes on the shape:

- `papers` rows exist for all three papers now. No paper has an active syllabus version or
  an approved configuration. Paper II and Paper III stay unconfigured until verified.
- Structure is shared: subjects, chapters, topics and configurations carry `paper_id` (or a
  parent that does), so no table is paper-specific.
- Official rules (count, time, marking) are **data**, never code constants.

## Data rules

- Store a source reference for every official fact: source name, URL, date checked.
- Store the minimum personal data. No national ID, no documents beyond study material.
- Uploaded PDFs have a retention rule, decided in Stage 3 (open question Q12).
- Deleting a user's data must delete their files too.
- Backups: the free plan has none. Read [../setup/backups.md](../setup/backups.md).
