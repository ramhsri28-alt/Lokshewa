# Database

**State** Eight migrations and thirty-seven tables exist as SQL, plus one private storage
bucket. Nothing is applied automatically and no remote project is linked from this
repository. The examination tables are empty of syllabus content and configuration values,
the document tables are empty until a user uploads a file, the question tables are empty
until the owner writes a question, and the AI tables are empty until a user asks a question.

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
| `public.examination_attempts` | `id`, `user_id`, `paper_id`, nullable `configuration_id`, `mode`, `configuration_snapshot`, `status`, `started_at`, `submitted_at`, `evaluated_at`, `time_limit_seconds`, `score`, `max_score`, `correct_count`, `wrong_count`, `unanswered_count`, `negative_marks`, `duration_seconds`, `result_reference` | One row per attempt |
| `public.examination_attempt_questions` | `id`, `attempt_id`, `question_id`, `question_version_id`, `question_version_number`, `question_snapshot`, opaque `question_reference`, `position`, `question_type`, `option_count`, `selected_options`, `marked_for_review`, `is_answered`, `awarded_marks` | Rows of one attempt |
| `public.documents` | `id`, `user_id`, `title`, `description`, `original_filename`, `storage_path`, `mime_type`, `source_format`, `file_size_bytes`, `page_count`, `status`, `progress_percent`, `pages_processed`, `pages_total`, error fields, processing and deletion timestamps, optional `syllabus_topic_id`, `syllabus_mapping_status` | One row per upload |
| `public.document_pages` | `id`, `document_id`, `page_number`, `text_content`, `char_count`, `extraction_method`, `confidence`, `needs_review`, `status`, error fields, `section_index`; unique on `(document_id, page_number)` | One row per page |
| `public.document_processing_sections` | `id`, `document_id`, `section_index`, `page_start`, `page_end`, `status`, `attempts`, error fields, timestamps; unique on `(document_id, section_index)` | One row per page range |
| `public.document_chapters` | `id`, `document_id`, `user_id`, `title`, `position`, `page_start`, `page_end`, `origin`, `status`, optional syllabus mapping | Chapter page ranges |
| `public.document_sections` | `id`, `chapter_id`, `document_id`, `title`, `position`, `page_start`, `page_end` | Section page ranges |
| `public.study_notes` | `id`, `user_id`, `document_id`, `chapter_id`, `section_id`, `kind`, `title`, `body`, `language`, `status`, `generation_source`, provider and model, `revision_of_note_id`, optional syllabus mapping, review timestamps | Editable notes |
| `public.study_note_sources` | `id`, `note_id`, `document_id`, `page_number`, `chapter_id`, `excerpt` | Page references of a note |
| `public.questions` | `id`, `user_id`, `paper_id`, optional subject/chapter/topic and document/chapter links, `question_type`, `stem`, `explanation`, `difficulty`, `status`, `origin`, provider and model, `duplicate_key`, `current_version`, `syllabus_mapping_status`, review and archive timestamps | One row per question |
| `public.question_options` | `id`, `question_id`, `position`, `text`; unique on `(question_id, position)`. Never holds the correct answer | Options of one question |
| `public.question_versions` | `id`, `question_id`, `version_number`, `stem`, `explanation`, `difficulty`, `options_snapshot` (jsonb), `change_note`, `created_by`; unique on `(question_id, version_number)` | Immutable wording snapshots |
| `public.question_version_keys` | `version_id` (PK), `correct_positions` (smallint[]) | Answer key. No client grant and no policy |
| `public.question_sources` | `id`, `question_id`, `document_id`, `document_chapter_id`, `page_number`, `page_end`, `excerpt`, `source_type`, `verification_status` | Source references of a question |
| `public.question_tags` | `id`, `question_id`, `tag` | Tags |
| `public.question_reviews` | `id`, `question_id`, `reviewer_id`, `action`, `reason`, `validation_summary` | Append-only review history |
| `public.practice_attempt_results` | `id`, `attempt_id`, `question_reference`, `question_id`, `question_version_id`, `answered`, `is_correct`, `selected_options`, `correct_positions`, `awarded_marks`; unique on `(attempt_id, question_reference)` | Frozen grading of one submitted attempt |
| `public.examination_omr_sheets` | `id`, `user_id`, `attempt_id`, `sheet_token`, `question_count`, `page_count`, `layout` | Frozen sheet template for one attempt |
| `public.examination_omr_scans` | `id`, `user_id`, `sheet_id`, `page_number`, `storage_path`, `original_filename`, `mime_type`, `byte_size`, `checksum`, `status`, error fields, image size, `quality`, `detected_markers` | One scanned page |
| `public.examination_omr_detections` | `id`, `scan_id`, `question_reference`, `question_position`, `page_number`, `detected_options`, `detected_option`, `confidence`, `status`, `reason`, `fill_ratios` | Machine reading of one scan |
| `public.examination_omr_corrections` | `id`, `scan_id`, `question_reference`, `question_position`, `previous_option`, `corrected_option`, `action`, `note`, `source` | Append-only manual corrections |
| `public.ai_conversations` | `id`, `user_id`, `title`, `status`, `provider`, `model`, `last_message_at`, timestamps | One row per AI conversation |
| `public.ai_messages` | `id`, `conversation_id`, `user_id`, `role`, `content`, `provider`, `model`, `is_mock`, `finish_reason`, `error_kind`, token counts, `created_at` | Append-only chat turns |
| `public.ai_message_citations` | `id`, `message_id`, `source_type`, `document_id`, `page_number`, `note_id`, `question_id`, `memory_id`, `excerpt`, `verified` | Source reference of one answer |
| `public.ai_memories` | `id`, `user_id`, `category`, `content`, `content_key`, `confidence`, `verified`, `status`, `source_reference`, `source_document_id`, `last_confirmed_at`, timestamps | Inspectable AI memory |
| `public.ai_generated_questions` | `id`, `user_id`, `document_id`, `page_numbers`, `stem`, `options`, `correct_positions`, `explanation`, `status`, `origin`, `provider`, `model`, timestamps | Draft question. Never an official question |
| `public.ai_content_chunks` | `id`, `user_id`, `source_type`, `source_id`, `document_id`, `page_number`, `chunk_index`, `content`, `content_hash`, nullable `embedding` (jsonb), `embedding_model`, `embedding_dimensions` | Optional retrieval index |
| `public.ai_rate_limits` | `user_id` (uuid, PK part, → `profiles.id`), `window_start` (timestamptz, PK part), `hits`, `created_at` | Private AI request counter. No client grant, no policy |

Storage: a private bucket `documents` with a 20 MB object limit, reached only through
`services/storage` and owner-scoped bucket policies.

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
- Document tables allow `select`, `insert`, `update` and `delete` only for the owner.
  Pages, sections and note sources inherit ownership from their document, chapter or note.
  A storage object is readable only inside the owner's folder.
- An approved note cannot be changed by an update; the trigger raises an error. A new draft
  revision is the only way to change approved content.
- A page with OCR text must be `needs_review` unless its confidence is 0.8 or higher.
- Question rows, options, sources, tags and results allow the owner only. Versions and reviews
  are insert-only for the client. `question_version_keys` is granted to no client role and has no
  policy: ownership-checked functions read it and grade an attempt. An exact live duplicate is
  blocked by a partial unique index on `(user_id, duplicate_key)` where `status <> 'archived'`.
- Practice reuses the attempt tables. `configuration_id` is nullable, and a check keeps the mode
  to the three practice values. The mode-specific rule is a value in the frozen snapshot, never a
  column default that could pass for an official rule.
- OMR sheets, scans, detections and corrections allow the authenticated owner only. Detections
  and corrections inherit ownership from their scan. `anon` has no access.
- AI conversations, memories, generated questions and content chunks allow the authenticated
  owner only. Messages and citations inherit ownership from their conversation. A message has
  no update grant and no update policy: a stored turn is append-only. An active memory is
  unique per user, category and normalised text. `ai_generated_questions.origin` is fixed to
  `ai_generated`, and no AI row is ever inserted into `questions`.
- `ai_rate_limits` has row-level security on, no policy and no grant to any client role.
  `consume_ai_rate_limit()` is the only client path: it is executable by `authenticated`,
  keys the row on `auth.uid()` and refuses any other user id. `purge_ai_rate_limits()` is
  executable by `service_role` only and is not scheduled by the migration.

Details: [../documents/README.md](../documents/README.md),
[../examination/domain-model.md](../examination/domain-model.md),
[../security/README.md](../security/README.md).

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
- Uploaded originals are kept until the user deletes them. Extracted text, chapters and
  notes stay after the original is deleted (see [../documents/README.md](../documents/README.md)).
- Deleting a user's data must delete their files too.
- Backups: the free plan has none. Read [../setup/backups.md](../setup/backups.md).
