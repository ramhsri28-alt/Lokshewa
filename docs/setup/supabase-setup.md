# Supabase Setup on a New Empty Project

This page prepares one new, empty Supabase project for Lokshewa Desk.
Follow the steps in order. Every check below is a read-only query.

## 0. Which project you may use

Use a new project that you create for Lokshewa Desk alone.

**Never point this repository at the project `erslwtzhdvvtpwjivqny`.**
That project belongs to another application. It holds other tables and other data.
The migrations in this repository would add tables to the same `public` schema and could
also replace that project's `public.set_updated_at()` function.

Rules:

- One application, one Supabase project.
- Do not reuse a project that has any other table in `public`.
- Do not copy the URL or the key of another project into `apps/web/.env.local`.
- No project reference and no credential is stored in this repository.

Before you apply anything, prove the project is empty. Open **SQL Editor** and run:

```sql
select table_name from information_schema.tables
where table_schema = 'public'
order by table_name;

select proname from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by proname;
```

Expected result: both queries return no rows.
If a query returns rows, stop. Create a new project instead.

## 1. Create the project

1. Sign in at <https://supabase.com> and create a project on the **Free** plan.
2. Choose a region near Nepal (Singapore or Mumbai).
3. Save the database password in your own password manager. The app does not need it.

## 2. Project settings in the dashboard

| Where | Setting | Value for local work |
|---|---|---|
| Project Settings → API | Project URL | Copy it for `NEXT_PUBLIC_SUPABASE_URL` |
| Project Settings → API | Publishable key (`sb_publishable_...`) | Copy it for `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Authentication → URL Configuration | Site URL | `http://localhost:3000` |
| Authentication → URL Configuration | Redirect URLs | `http://localhost:3000/auth/callback` |
| Authentication → Providers → Email | Email provider | On |
| Authentication → Providers → Email | Confirm email | Off for this test project |
| Authentication → Providers → Email | Minimum password length | 8 or more |
| Authentication → Providers → Google | Google | Off. See [google-oauth.md](google-oauth.md) when you need it |

Notes:

- The app needs no `service_role` key, no secret key and no database password.
  There is no admin client, so nothing can bypass row-level security.
- The publishable key is safe in the browser. Row-level security limits every row.
- No extra extension is needed. `gen_random_uuid()` is built in to PostgreSQL 13 and newer.
- The `auth` and `storage` schemas exist in every project. Migration 4 uses them.

## 3. Apply the eight migrations

There is no Supabase CLI config and no linked project in this repository.
Apply each file by hand in **SQL Editor**, in name order, one file at a time:

1. `supabase/migrations/20261211000000_create_profiles.sql`
2. `supabase/migrations/20261211000100_create_user_preferences.sql`
3. `supabase/migrations/20261212000000_create_examination_foundation.sql`
4. `supabase/migrations/20261213000000_create_document_library.sql`
5. `supabase/migrations/20261214000000_create_question_bank.sql`
6. `supabase/migrations/20261215000000_create_omr_examination_tables.sql`
7. `supabase/migrations/20261216000000_create_ai_study_companion.sql`
8. `supabase/migrations/20261217000000_create_ai_rate_limits.sql`

Each file must end with "Success. No rows returned". A red error means stop.
Do not run a file a second time: `create policy` fails on a policy that already exists.
Fix a mistake with a new migration, never by editing an applied file.

Rules and the full check list: [migrations.md](migrations.md).

## 4. Check the structure

Run in **SQL Editor**:

```sql
-- 37 tables with row-level security on.
select count(*) as tables, count(*) filter (where relrowsecurity) as with_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r';

-- 95 per-action policies in public, 3 on the storage bucket.
select schemaname, count(*) from pg_policies
group by schemaname order by schemaname;

-- The three paper rows of the foundation migration.
select code, name, status from public.papers order by position;

-- The private bucket that migration 4 creates.
select id, public, file_size_limit from storage.buckets where id = 'documents';

-- These must all be 0: no study content is inserted by any migration.
select
  (select count(*) from public.syllabus_versions) as syllabus_versions,
  (select count(*) from public.examination_configurations) as configurations,
  (select count(*) from public.questions) as questions,
  (select count(*) from public.examination_attempts) as attempts,
  (select count(*) from public.examination_omr_sheets) as omr_sheets;

-- AI chat turns are append-only: this must return no UPDATE row for ai_messages.
select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'public'
  and table_name in ('ai_conversations', 'ai_messages', 'ai_message_citations',
                     'ai_memories', 'ai_generated_questions', 'ai_content_chunks')
  and grantee = 'anon'
order by table_name;

-- No OMR table may grant an edit or a delete to a client role.
select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'public' and table_name like 'examination_omr_%'
  and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')
order by table_name, grantee;
```

Expected:

- `tables = 37` and `with_rls = 37`.
- `public` has 95 policies, `storage` has 3. The count stays 95: `ai_rate_limits` has no
  policy by design, and `question_version_keys` has none either.
- `paper-1` has the status `draft`; `paper-2` and `paper-3` have the status `reserved`.
- The `documents` bucket is not public and has a 20 MB object limit.
- Every content count is 0.
- The last query returns no rows.

## 5. Local environment variables

```bash
cp .env.example apps/web/.env.local
```

For the shared AI request limit, leave `AI_RATE_LIMIT_STORE` unset (the default is the
shared database store) or set it to `supabase`. Set it to `memory` only for a local test
with one server process. See [../architecture/ai-providers.md](../architecture/ai-providers.md).

Edit `apps/web/.env.local`. Keep only names and values from the new project:

| Name | Value | Public? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-new-project-ref>.supabase.co` | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key of the new project | Yes |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | Yes |
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | `false` | Yes |
| `REGISTRATION_MODE` | `closed`, or `open` for the test run only | No |
| `SIGNUP_INVITE_CODE` | only when `REGISTRATION_MODE=invite` | No |

`apps/web/.env.local` is git-ignored. Never commit it and never paste a key into a document.
The names are checked by `services/config/env.ts`; a wrong name gives a clear error.

Restart `npm run dev` after every change to this file.

## 6. Run the app

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. Sign up, sign in, then open the dashboard.
A new sign-up creates one `public.profiles` row and one `public.user_preferences` row
through triggers. Check it:

```sql
select count(*) from public.profiles;
select count(*) from public.user_preferences;
```

Both counts must be equal to the number of users in Authentication → Users.

## 7. Test Digital and Printed OMR

Follow [stage4-test-data.md](stage4-test-data.md). It adds two test users, one approved
examination configuration and four approved test questions, then tests both OMR modes,
then removes the test data.

## 8. Free-plan limits that matter

| Limit | Effect |
|---|---|
| Project pauses after about one week with no activity | Open the dashboard to wake it |
| 500 MB database | Enough for test data |
| Two active projects | The Lokshewa project is one of them |
| No scheduled backups | See [backups.md](backups.md) |

Limits change. Check the Supabase pricing page before you rely on a number.

## 9. Start over

To rebuild the schema, create a new empty project and repeat steps 1 to 4.
Do not drop the `auth` schema and do not delete a project that holds data you need.
