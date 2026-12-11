# Backups and Recovery (Free Plan)

The owner asked for **automatic backup and recovery**. This page states what the free plan
really gives, and what it does not.

## Short answer

| Claim | True on the Supabase free plan? |
|---|---|
| Automatic daily backups, restorable | **No.** Daily backups are a paid-plan feature |
| Point-in-time recovery | **No.** That is a paid add-on |
| Automatic backup you configure yourself | **No.** The free plan has no scheduler you can point at your database |
| Manual export you can do today | **Yes** |

Supabase keeps your project data, but on the free plan there is no scheduled backup you
can restore. A paused or deleted project, or a bad `delete`, has no free undo.

## What is actually available for free

1. **Manual SQL export.** Supabase dashboard → **Database → Backups**, or the SQL
   Editor. Use `pg_dump` with the connection string from **Project Settings → Database**
   if you have the CLI:
   ```bash
   pg_dump "$SUPABASE_DB_URL" --schema=public --no-owner --file=loksewa-$(date +%F).sql
   ```
   Keep `SUPABASE_DB_URL` in your password manager, never in a file in this repository.
2. **Manual CSV export** of the two tables from the Table Editor. Enough for Stage 1.
3. **Your own copy of the migrations.** The schema is reproducible from
   `supabase/migrations`. That covers structure, not data.

## Honest description of a manual export

A manual export is **not** an automatic backup. It runs when you remember to run it. If the
project pauses for a week, or the laptop is closed, nothing is saved. Write it down that
way in any plan.

## A free-compatible fallback

Do this after the first real study data exists (Stage 2), not now:

1. Once a week, run the export above.
2. Store the file in private cloud storage you already have, or on an encrypted disk.
3. Keep three copies: this week, last week, the week before.
4. Once a month, restore one into a throwaway project and check the tables.

Stage 1 data is a profile and a preference row. If it is lost, sign in again and the
triggers rebuild both rows. Nothing important is at risk yet.

## What this costs

Nothing. No paid backup service is added, and no paid plan is activated.

## Limits to re-check later

Free-plan terms change. Before Stage 10, read the Supabase pricing page again and update
this page with the date you checked.
