# Database Migrations

Migrations are forward-only SQL files in `supabase/migrations`.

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

The examination migration adds structure only. It inserts no syllabus version, no subject,
no chapter, no topic, no configuration value and no question. Paper II and Paper III are
inserted with the status `reserved`. Questions, documents, OMR results and AI memory belong
to later stages.

## How to apply

There is no linked Supabase CLI project and no automatic migration in Stage 1. Apply by
hand:

1. Open the SQL Editor in the Supabase dashboard.
2. Paste one file at a time, in name order, and run it.
3. Record the date and the applied file names where you keep your notes.

Verify:

```sql
select relname, relrowsecurity from pg_class
where relname in (
  'profiles', 'user_preferences', 'examinations', 'papers', 'syllabus_versions',
  'subjects', 'chapters', 'topics', 'examination_configurations',
  'examination_attempts', 'examination_attempt_questions'
);

select tablename, policyname, cmd from pg_policies
where schemaname = 'public'
order by tablename, policyname;

select code, status from public.papers order by position;
```

Expected: `relrowsecurity = true` on all eleven tables, seventeen policies, and three paper
rows where `paper-2` and `paper-3` have the status `reserved`. No row is expected in
`syllabus_versions` or `examination_configurations`.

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

## Reset a local database

There is no local Supabase stack in Stage 1. To start again on a free project:

1. Create a second project, or delete the rows you made (`delete from auth.users` cascades
   to both tables).
2. Apply both files in order.

Do not drop the `auth` schema.
