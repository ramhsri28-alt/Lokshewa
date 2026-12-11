# supabase/migrations

**State** Empty. First file in Stage 1.

## Naming

```
YYYYMMDDHHMMSS_short_description.sql
20260101000000_create_profiles.sql
```

The timestamp prefix sorts. Two people never pick the same name by accident.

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
