# supabase/migrations

**State** Eight files. They build the whole schema from an empty database.

## Naming

```
YYYYMMDDHHMMSS_short_description.sql
20260101000000_create_profiles.sql
```

The timestamp prefix sorts. Two people never pick the same name by accident.

**Ordering caution.** The prefixes above run ahead of the calendar: `20261214000000` to
`20261216000000` are later than the date this work was written. Supabase applies these files
in filename order and refuses a new migration whose version is lower than the last applied
one. A file generated from today's clock (`supabase migration new`) would therefore get a
prefix that sorts *before* the question bank, the OMR tables and the AI tables, and a fresh
build would run it too early. When the clock has not caught up, rename the generated file to
a prefix above the highest existing one before you commit it,
for example `20261218000000_...`.

`tests/unit/database/migration-order.test.ts` fails when the sorted list stops matching the
dependency order. That turns a silent order break into a test error.

The `20261216` and `20261217` names themselves are correct as they stand: they are the
current highest prefixes, and the rate-limit migration must run after `public.profiles`,
which it references. Only a future migration needs care.

## Order

1. `20261211000000_create_profiles.sql`
2. `20261211000100_create_user_preferences.sql`
3. `20261212000000_create_examination_foundation.sql`
4. `20261213000000_create_document_library.sql`
5. `20261214000000_create_question_bank.sql`
6. `20261215000000_create_omr_examination_tables.sql`
7. `20261216000000_create_ai_study_companion.sql`
8. `20261217000000_create_ai_rate_limits.sql`

## Rules

1. Forward only. Never edit an applied migration.
2. One purpose per file. A fix is a new file.
3. Destructive change = three steps: add the new shape, backfill, then drop in a later
   migration.
4. Every migration that adds a user table enables row-level security and its policies in
   the same file.
5. Local rebuild from an empty database must succeed using these files in order.
6. Record the change in `docs/database/README.md`.
7. No secret, key or personal data in a migration.
8. Apply only to a new, empty project of this application. Never to a project that already
   holds another application's tables, for example `erslwtzhdvvtpwjivqny`.
