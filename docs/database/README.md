# Database

**No schema exists yet.** This page defines the policy only.

## Policy

- Supabase Postgres is the database.
- Schema changes are SQL migrations in `supabase/migrations`.
- Migration names: `YYYYMMDDHHMMSS_short_description.sql`. The prefix sorts.
- Forward only: an applied migration is never edited. Fix it with a new migration.
- Local rebuilds must work from migrations alone, on an empty database.
- Seed files in `supabase/seed` are for local tests only. Never fake exam data.
- Every table has row-level security enabled before any feature uses it (Stage 10 review).
- The database is reached only through `services/database`. No component, no module.

## Planned shape (subject to change per stage)

| Stage | Tables |
|---|---|
| 1 | `profiles` |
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
