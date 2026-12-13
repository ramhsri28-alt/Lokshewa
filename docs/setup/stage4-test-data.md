# Stage 4 Test Data Setup

Use this guide only on the new, empty Lokshewa Desk project that you made with
[supabase-setup.md](supabase-setup.md). Do not use production credentials.
Do not apply these steps to a production database.

**Never use the project `erslwtzhdvvtpwjivqny`.** It belongs to another application.

This guide prepares one small paper so you can test Digital OMR and Printed OMR in a real browser.
All values below are test values. They are not official examination rules.

Every SQL block below was run against a real PostgreSQL 17 engine with the six examination migrations
applied. The cleanup order in step 7 matters: read the note there before you delete.

## 1. Required values

Create `apps/web/.env.local` from `.env.example`. Set these values:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL from Dashboard → Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key from the same page |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` |
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | `false` |
| `REGISTRATION_MODE` | `open` for this test run only |

Do not set `service_role`, a secret key, or a database password in the app.
Do not commit `.env.local`.

## 2. Apply the migrations

Apply these files in order in Dashboard → SQL Editor. Read
[supabase-setup.md](supabase-setup.md) first, because it also lists the project settings
you need. The files:

1. `20261211000000_create_profiles.sql`
2. `20261211000100_create_user_preferences.sql`
3. `20261212000000_create_examination_foundation.sql`
4. `20261213000000_create_document_library.sql`
5. `20261214000000_create_question_bank.sql`
6. `20261215000000_create_omr_examination_tables.sql`

Check the OMR tables:

```sql
select relname, relrowsecurity
from pg_class
where relname like 'examination_omr_%'
order by relname;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public' and tablename like 'examination_omr_%'
order by tablename, policyname;
```

Expected result: four tables, row level security on for each table, and eight policies
(two per table: one for select, one for insert). Run this check too. It must return no rows:

```sql
select grantee, table_name, privilege_type
from information_schema.table_privileges
where table_schema = 'public' and table_name like 'examination_omr_%'
and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')
order by table_name, grantee;
```

## 3. Create two test accounts

Create two accounts in Dashboard → Authentication → Users → Add user:

- Test user A: the owner of the test questions and attempts.
- Test user B: the second user for security checks.

Turn off email confirmation for this test project only, or confirm each email yourself.
Record each user id from `public.profiles`. A profile row is created for each new auth user.

Start the app and sign in as test user A once before you run the data SQL. This creates the profile the SQL needs.

## 4. Create one approved configuration

Paper I already exists with `code = 'paper-1'`. It needs one active configuration.
The code needs these fields: `duration_minutes`, `total_questions`, `marks_per_question`,
`total_marks`, and `negative_marks_per_wrong_answer`. `passing_marks` is optional.
`total_marks` must equal `total_questions * marks_per_question`.
The app also needs `status = 'approved'`, `is_active = true`, and `availability = 'available'`.
The database requires `verified_at` and `approved_at` when the status is approved.

Run this SQL in the test project only:

```sql
insert into public.examination_configurations (
  paper_id, version_label, status, is_active,
  duration_minutes, total_questions, marks_per_question, total_marks,
  negative_marks_per_wrong_answer, passing_marks,
  availability, verified_at, approved_at
)
select id, 'stage4-test-v1', 'approved', true,
  60, 4, 1, 4,
  0, 2,
  'available', now(), now()
from public.papers
where code = 'paper-1'
on conflict (paper_id, version_label) do nothing;
```

Use the same small numbers in the test below: 4 questions, 1 mark each, no penalty, pass at 2.

## 5. Add four approved test questions

The app reads approved questions for the signed-in owner. Each question needs:

- One row in `public.questions` with `status = 'approved'` and `approved_at` set.
- Four rows in `public.question_options` with positions 1 to 4.
- One row in `public.question_versions` with `version_number = 1` and an `options_snapshot` array.
- One row in `public.question_version_keys` with the correct position for that version.

`duplicate_key` must be at least 5 characters and unique per user for live questions.
Keep `syllabus_mapping_status = 'unmapped'` and leave subject, chapter, and topic empty.

The SQL below gives the questions to the oldest profile. Create test user A first, so that
profile is user A. Run in the test project only:

```sql
with test_user as (
  select id as user_id from public.profiles order by created_at limit 1
),
test_paper as (
  select id as paper_id from public.papers where code = 'paper-1' limit 1
),
made_questions as (
  insert into public.questions (
    user_id, paper_id, question_type, stem, explanation, difficulty,
    status, origin, duplicate_key, current_version, syllabus_mapping_status, approved_at
  )
  select u.user_id, p.paper_id, 'mcq_single',
    'Stage 4 test question ' || n || ': which option is correct?',
    'Test explanation ' || n || '.',
    'easy', 'approved', 'manual',
    'stage4-test-question-' || n, 1, 'unmapped', now()
  from test_user u, test_paper p, generate_series(1, 4) as n
  returning id, stem
)
insert into public.question_options (question_id, position, text)
select q.id, o.position, 'Option ' || o.position
from made_questions q
cross join (values (1), (2), (3), (4)) as o (position);

with test_user as (
  select id as user_id from public.profiles order by created_at limit 1
),
made_versions as (
  insert into public.question_versions (
    question_id, version_number, stem, explanation, difficulty, options_snapshot, created_by
  )
  select q.id, 1, q.stem, q.explanation, q.difficulty,
    '[{"position":1,"text":"Option 1"},{"position":2,"text":"Option 2"},{"position":3,"text":"Option 3"},{"position":4,"text":"Option 4"}]'::jsonb,
    u.user_id
  from public.questions q, test_user u
  where q.user_id = u.user_id and q.duplicate_key like 'stage4-test-question-%'
  returning id
)
insert into public.question_version_keys (version_id, correct_positions)
select id, array[1]::smallint[] from made_versions
on conflict (version_id) do nothing;
```

All four test questions use option 1 as the correct answer. Change the key array only for a question you mean to mark differently.

## 6. Start the app and test

```bash
npm ci
npm run dev
```

Open `http://localhost:3000/omr` as test user A.

Digital test:

1. Start a Digital OMR attempt.
2. Answer and change answers. Each answer saves at once.
3. Move between questions, then refresh the page. Saved answers stay.
4. Submit once. Try to submit again. The result must stay the same.
5. Open the result and check the score and question by question analysis.

Printed test:

1. Open the printed page for the same attempt.
2. Download the PDF. Print it at 100% scale, or render a scan image from the sheet.
3. Upload the scan through the file input.
4. Check the machine read for each question.
5. Correct one uncertain question. Save the correction.

No storage bucket is needed for OMR. A scan row stores only a text path in
`storage_path`; the image stays in the browser and is read there.
6. Evaluate. Refresh the page. The result must stay the same.
7. Evaluate again. No new result set must be made.

Expected score for the sample above: the score follows the answers you marked.
With option 1 correct on all four questions, four option 1 answers score 4 of 4.

Security test:

1. Sign in as test user B.
2. Open test user A's attempt, scan, and printed pages by their ids.
3. Each page must show not found, and corrections must fail.
4. Try to change or remove one of test user A's correction rows directly (SQL Editor is
   signed in as the owner, so use the app's REST API or a test script with user A's token).
   The database must deny it: corrections are append-only.

## 7. Clean up safely

Delete test data in this order. Run only in the test project:

```sql
-- Owner-level SQL Editor access bypasses the append-only grants, so these deletes work here.
-- The same deletes are denied for signed-in app users.
--
-- Delete the attempts first. A submitted attempt keeps its answers through a trigger:
-- a direct delete of `examination_attempt_questions` fails with
-- "Answers cannot change after submission." Deleting the attempt removes its answers,
-- its practice results, its OMR sheet, its scans, detections and corrections.
-- This statement deletes every attempt in the project, so run it only in the
-- test project that holds test data and no other data.
delete from public.examination_attempts;
delete from public.question_version_keys where version_id in (
  select id from public.question_versions where question_id in (
    select id from public.questions where duplicate_key like 'stage4-test-question-%'
  )
);
delete from public.question_versions where question_id in (
  select id from public.questions where duplicate_key like 'stage4-test-question-%'
);
delete from public.question_options where question_id in (
  select id from public.questions where duplicate_key like 'stage4-test-question-%'
);
delete from public.questions where duplicate_key like 'stage4-test-question-%';
delete from public.examination_configurations where version_label = 'stage4-test-v1';
```

Then delete the two test users in Dashboard → Authentication → Users. Their profile and
preference rows go with them. Check the result:

```sql
select
  (select count(*) from public.questions) as questions,
  (select count(*) from public.examination_configurations) as configurations,
  (select count(*) from public.examination_attempts) as attempts,
  (select count(*) from public.examination_omr_sheets) as omr_sheets,
  (select count(*) from public.question_version_keys) as answer_keys;
```

Expected: every count is 0. The three paper rows from migration 3 stay, because they are
structure, not test data.

Set `REGISTRATION_MODE` back to `closed` when the test ends.
