# supabase/migrations

**State** Seven files. They build the whole schema from an empty database.

## Naming

```
YYYYMMDDHHMMSS_short_description.sql
20260101000000_create_profiles.sql
```

The timestamp prefix sorts. Two people never pick the same name by accident.

## Order

1. `20261211000000_create_profiles.sql`
2. `20261211000100_create_user_preferences.sql`
3. `20261212000000_create_examination_foundation.sql`
4. `20261213000000_create_document_library.sql`
5. `20261214000000_create_question_bank.sql`
6. `20261215000000_create_omr_examination_tables.sql`
7. `20261216000000_create_ai_study_companion.sql`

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
