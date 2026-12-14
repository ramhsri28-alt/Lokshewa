# Database Migrations

Migrations are forward-only SQL files in `supabase/migrations`.

Apply them only to a new, empty project made for this application. Procedure:
[supabase-setup.md](supabase-setup.md). Never apply them to a project that another
application uses, such as `erslwtzhdvvtpwjivqny`.

## Naming and order

```
YYYYMMDDHHMMSS_short_description.sql
```

The timestamp prefix sorts lexicographically, so the order is the order of names. Two
files never share a prefix (a unit test checks this).

## Current files

| File | Adds |
|---|---|
| `20261211000000_create_profiles.sql` | `public.profiles`, RLS, `set_updated_at()`, `handle_new_user()` trigger on `auth.users` |
| `20261211000100_create_user_preferences.sql` | `public.user_preferences`, RLS, trigger that creates a preferences row with each profile |
| `20261212000000_create_examination_foundation.sql` | `examinations`, `papers`, `syllabus_versions`, `subjects`, `chapters`, `topics`, `examination_configurations`, `examination_attempts`, `examination_attempt_questions`; RLS; two immutability triggers; three structure rows (one examination, three papers) |
| `20261213000000_create_document_library.sql` | `documents`, `document_pages`, `document_processing_sections`, `document_chapters`, `document_sections`, `study_notes`, `study_note_sources`; RLS; private `documents` storage bucket and its policies; approved-note immutability trigger |
| `20261214000000_create_question_bank.sql` | `questions`, `question_options`, `question_versions`, `question_version_keys`, `question_sources`, `question_tags`, `question_reviews`, `practice_attempt_results`; RLS and policies; four security-definer functions; the attempt extension (`mode`, counts, penalty, duration, nullable `configuration_id`) |
| `20261215000000_create_omr_examination_tables.sql` | `examination_omr_sheets`, `examination_omr_scans`, `examination_omr_detections`, `examination_omr_corrections`; minimum grants (select, insert only; corrections are append-only); eight per-action ownership policies |
| `20261216000000_create_ai_study_companion.sql` | `ai_conversations`, `ai_messages`, `ai_message_citations`, `ai_memories`, `ai_generated_questions`, `ai_content_chunks`; RLS and owner policies; messages are append-only for the client |
| `20261217000000_create_ai_rate_limits.sql` | `ai_rate_limits` (PK `user_id` + `window_start`); RLS on, no policy, no client grant; `consume_ai_rate_limit()` for `authenticated`; `purge_ai_rate_limits()` for `service_role` only |
| `20261218000000_fix_attempt_evaluation_transition.sql` | Redefines `enforce_attempt_immutability()` so the one legitimate `submitted → evaluated` close (recording the score) is allowed, while `submitted_at`, owner/paper/configuration/snapshot, `started_at` and `time_limit_seconds` stay frozen and evaluated attempts stay read-only. No table, policy or grant change |

The examination migration adds structure only. It inserts no syllabus version, no subject,
no chapter, no topic, no configuration value and no question. Paper II and Paper III are
inserted with the status `reserved`. The document migration adds structure and access rules
only: no document row, no page, no chapter and no note is inserted. The question-bank
migration adds tables, functions and access rules only: no question, option, version, key,
source, tag or review row is inserted. OMR results and AI memory belong to later stages.

## How to apply

There is no linked Supabase CLI project and no automatic migration. Apply by hand:

0. Prove the project is empty. Both queries must return no rows:

   ```sql
   select table_name from information_schema.tables
   where table_schema = 'public' order by table_name;

   select proname from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' order by proname;
   ```

   A row means the project holds another application's objects. Stop and create a new
   project. Migration 1 uses `create or replace function public.set_updated_at()`, so on a
   used project it would replace that project's own function.
1. Open the SQL Editor in the Supabase dashboard.
2. Paste one file at a time, in name order, and run it.
3. Record the date and the applied file names where you keep your notes.

Verify:

```sql
select relname, relrowsecurity from pg_class
where relname in (
  'profiles', 'user_preferences', 'examinations', 'papers', 'syllabus_versions',
  'subjects', 'chapters', 'topics', 'examination_configurations',
  'examination_attempts', 'examination_attempt_questions',
  'questions', 'question_options', 'question_versions', 'question_version_keys',
  'question_sources', 'question_tags', 'question_reviews', 'practice_attempt_results'
);

select tablename, policyname, cmd from pg_policies
where schemaname = 'public'
order by tablename, policyname;

select code, status from public.papers order by position;

select id, public, file_size_limit from storage.buckets where id = 'documents';

select tablename, policyname, cmd from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;
```

Expected: `relrowsecurity = true` on all forty-three tables (the `app_owners` and
`news_refresh_limits` tables have no write policy by design) and 3 on
`storage.objects`, and three paper rows where `paper-2` and `paper-3` have the status
`reserved`. The `documents` bucket exists with `public = false` and a 20 MB limit. No row is
expected in `syllabus_versions`, `examination_configurations`, `documents`, `document_pages`,
`study_notes`, `questions` or `question_version_keys`.

All eleven migrations are applied to the dedicated project `tgbmlffathagthldwzrq` (verified
2026-12-14; migration 10 adds the four `news_*` tables with RLS and 18 verified
seeded feeds, and migration 11 adds `app_owners`, `news_bookmarks`, the source
health columns, the article `archived_at` and `syllabus_topic_id` columns, five
more verified feeds and a disabled watch list. See
[../current-affairs/README.md](../current-affairs/README.md) and
[../verification/current-affairs-followups.md](../verification/current-affairs-followups.md).
Earlier operational detail: [../verification/stage4-stage5-operational.md](../verification/stage4-stage5-operational.md).
Migration 9 was applied with `supabase db push --remote` and verified:
`submitted → evaluated` succeeds and records the score; every other change to a
submitted or evaluated attempt is still rejected.

The four OMR tables must also show `relrowsecurity = true`, and no OMR table may grant
`UPDATE`, `DELETE` or `TRUNCATE` to `anon`, `authenticated` or `PUBLIC` (corrections are
append-only):

```sql
select relname, relrowsecurity
from pg_class
where relname like 'examination_omr_%'
order by relname;

select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'public' and table_name like 'examination_omr_%'
and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')
order by table_name, grantee;
```

## Validate the OMR migration on a disposable database

`scripts/validate-omr-postgres.mjs` runs the six examination migrations against a real PostgreSQL 17
engine (PGlite, in memory) with two test identities, and checks the OMR grants, policies,
append-only behaviour, and cross-user isolation. It never touches a network database.

```bash
npm i --no-save @electric-sql/pglite   # one-time; not a project dependency
node scripts/validate-omr-postgres.mjs
```

## Validate the shared rate-limit migration on a disposable database

`scripts/validate-rate-limits-postgres.mjs` runs all eight migrations against a real PostgreSQL 17
engine (PGlite, in memory) and checks the table count (37, all with RLS on), the policy
count (95), the function grants, the atomic limit, per-user isolation, refusal of another
user id, and denial of direct table access. It never touches a network database.

```bash
npm i --no-save @electric-sql/pglite   # one-time; not a project dependency
node scripts/validate-rate-limits-postgres.mjs
```

The migrations are applied once each, in name order, matching this repository's workflow.
They are not fully idempotent: `create table if not exists` and `create index if not exists`
are safe to repeat, but `create policy` is not. A second run stops at the first existing
policy and changes nothing. Never re-run a file by hand on a project where it already applied;
fix mistakes with a new migration.

`question_version_keys` must show `relrowsecurity = true` and no grant to `authenticated`:

```sql
select grantee, privilege_type from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'question_version_keys';
```

Expected: only the owner role. `anon` and `authenticated` have no row.

Migration 4 also expects the storage schema, which every Supabase project has. If your
project restricts `storage.objects`, apply the three bucket policies by hand.

## Rules

1. **Never edit an applied migration.** Fix a mistake with a new migration.
2. **No destructive change without a written reason.** No `drop table`, no `truncate`.
   The unit test `tests/unit/database/migrations.test.ts` fails on those words.
3. **Every new table enables row-level security in the same file** that creates it.
4. **Every table gets a policy pair** (select own, update own) unless it is read-only.
   A table with RLS on and no policy is unreachable by the app, which is safe but useless.
   Reference tables in migration 3 are read-only by design: `select` only, no write policy.
5. **Security-definer functions need `set search_path = ''`** and an explicit `revoke
   execute` from `public`, `anon` and `authenticated`. Both triggers do this. Their only
   job is to create the default rows.
6. **No dashboard-only schema change.** If you change something in the dashboard, write
   the matching migration at once, or the local story and the database disagree.
7. **Never apply a migration to a project you do not own**, and never from CI. CI only
   checks that the files are well formed.

## The `public.set_updated_at()` function

Migration 1 creates `public.set_updated_at()`, and every later migration calls it from its
triggers. Review result (2026-12-13):

- A new, empty project has no function with that name, so nothing is replaced and no
  change to any migration is needed.
- The function name is generic. On a project that another application uses, migration 1
  would replace that application's function of the same name, because it uses
  `create or replace`. That is a reason to keep one project per application, not a reason
  to rename the function.
- Renaming it would touch six applied migrations and add no safety for this project.
- Do not use the other project to test these migrations. Use the pre-flight query in
  "How to apply": it shows any existing function before you start.

## Why the triggers use security definer

`handle_new_user()` runs on an insert into `auth.users`, a table the app cannot write
directly. The function must be able to insert into `public.profiles`. It is marked
`security definer`, so it runs with the owner's rights, and it is narrowed:

- `set search_path = ''` — every name is fully qualified (`public.profiles`), so a fake
  table in another schema cannot be picked up.
- `revoke execute ... from public, anon, authenticated` — the app cannot call it directly.
- One `insert`, with `on conflict do nothing`.

`handle_new_profile_preferences()` follows the same pattern and creates the
`user_preferences` row for each profile.

## Delete a user's rows

`delete from auth.users` cascades to that user's profile, preferences, attempts,
documents, notes, questions and OMR sheets and scans.

A submitted attempt cannot lose its answers by a direct delete of
`examination_attempt_questions`: a trigger raises "Answers cannot change after submission."
Delete the attempt row instead. Its answers, practice results, OMR sheet, scans,
detections and corrections go with it.

## Reset a local database

There is no local Supabase stack. To start again on a free project:

1. Create a new, empty project and repeat the setup steps, or
2. delete the rows you made, in the order above, and keep the schema.

Do not drop the `auth` schema.
