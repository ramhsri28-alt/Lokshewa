# Examination domain model

**State** Structure exists in migration 3 and in code. The tables are empty of syllabus
content: no subject, chapter or topic row exists, and no configuration value is recorded.

## The chain

```
Examination
  └── Paper (paper-1, paper-2, paper-3)
        ├── SyllabusVersion
        │     └── Subject
        │           └── Chapter
        │                 └── Topic        ← questions, notes and OMR items link here later
        └── ExaminationConfiguration  (one active version per paper)
```

The order is fixed: **Examination → Paper → Subject → Chapter → Topic → Questions**. The
question side is not built yet.

## Entities

| Entity | Table | Key fields | Notes |
|---|---|---|---|
| Examination | `examinations` | `code` (unique), `name`, `status` | One row: `nayab-subba`. `status` is `draft` |
| Paper | `papers` | `examination_id`, `code`, `position`, `status` | Three rows. Paper I is `draft`; Paper II and III are `reserved` |
| Syllabus version | `syllabus_versions` | `paper_id`, `version_label`, dates, `source_reference`, verification and approval status, `is_active`, `superseded_by_version_id` | No row exists |
| Subject | `subjects` | `paper_id`, `syllabus_version_id`, `title`, `position` | Belongs to one syllabus version |
| Chapter | `chapters` | `subject_id`, `title`, `position` | No `paper_id`: the subject carries it |
| Topic | `topics` | `chapter_id`, `title`, `position` | The link point for future questions |
| Configuration | `examination_configurations` | see [configuration-lifecycle.md](configuration-lifecycle.md) | No row exists |
| Attempt | `examination_attempts` | `user_id`, `paper_id`, `configuration_id`, snapshot, status, times, score | Empty |
| Attempt question | `examination_attempt_questions` | `attempt_id`, opaque `question_reference`, `position`, selected options, review mark | Empty |

## Relationships and rules

- `papers.code` is limited to `paper-1`, `paper-2`, `paper-3`. Positions 1, 2, 3 are unique
  per examination.
- `subjects.syllabus_version_id` is required. A subject cannot exist without a syllabus
  version, so content cannot appear before its version is recorded.
- A chapter inherits its paper through its subject. A topic inherits through its chapter.
- Uniqueness: one title per version (subjects), per subject (chapters), per topic list
  (chapters). Position is a positive whole number.
- Every structure row has a `status` of `reserved`, `draft`, `active` or `retired`, and an
  optional `source_reference`.
- A syllabus version and a configuration each have at most one active row per paper, enforced
  by a partial unique index.

## Three papers from day one

`paper-1`, `paper-2` and `paper-3` exist as rows. Paper II and Paper III are `reserved`.
No subject, chapter or topic row is created for them. No code path adds content to a
reserved paper without a verified syllabus version.

## What is not here

- No official Paper I syllabus, subject, chapter or topic.
- No Paper II or Paper III content, pattern or marking.
- No question, option, explanation or result.
- No OMR sheet or image.

## How later modules use it

| Module | Uses | Adds later |
|---|---|---|
| PDF intelligence and notes (Stage 2) | `topics`, `papers`, syllabus version | `documents` with page references, notes linked to a topic |
| Question bank and MCQ practice (Stage 3) | `topics`, `examination_configurations` | `questions`, options, explanations, practice sessions |
| OMR (Stage 4) | configurations, attempts, `examination_attempt_questions` | OMR sheet layout and image processing, separate from scoring rules |

Those tables do not exist yet, and this document does not promise their shape. It only
states where they will attach.

## Code map

| Concern | File |
|---|---|
| Types | `shared/types/examination.ts`, `shared/constants/examination.ts` |
| Paper rules | `modules/examination/papers.ts` |
| Configuration rules | `modules/examination/configuration.ts` |
| Scoring | `modules/examination/scoring.ts` |
| Syllabus version rules | `modules/examination/syllabus-versions.ts` |
| Attempt rules | `modules/examination/attempts.ts` |
| Readiness states | `modules/examination/readiness.ts` |
| Overview composition | `modules/examination/overview.ts` |
| Attempt orchestration | `modules/examination/attempt-service.ts` |
| Reads | `services/database/examination-repository.ts` |
| Attempt data access | `services/database/attempts-repository.ts` |
| Schema | `supabase/migrations/20261212000000_create_examination_foundation.sql` |
