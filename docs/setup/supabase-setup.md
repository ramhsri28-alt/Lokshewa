# Supabase Setup

Stage 1 needs one free Supabase project: Postgres, Auth and row-level security.
Storage, edge functions and backups are not used yet.

## 1. Create the project

1. Sign in at <https://supabase.com> and create a project on the **Free** plan.
2. Choose a region near Nepal (Singapore or Mumbai) for lower latency.
3. Save the database password in your own password manager. The app does not need it.

Nothing in this repository creates the project. No credentials are committed.

## 2. Copy the API values

Supabase dashboard → **Project Settings → API** (or the **Connect** dialog):

| Dashboard value | Environment variable | Visibility |
|---|---|---|
| Project URL | `NEXT_PUBLIC_SUPABASE_URL` | Public |
| Publishable key (`sb_publishable_...`) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public |

Older projects show an `anon` key instead of a publishable key. Either works in the same
place. The key is safe in the browser because row-level security limits every row.

**Never** put these in the app:

- `service_role` key or any secret key
- Database password
- OAuth client secret

Stage 1 has no server-side admin client at all, so there is nothing that could bypass RLS.

## 3. Apply the migrations

The migrations are written but **not applied by any tool here**. Apply them by hand:

1. Open the Supabase dashboard → **SQL Editor**.
2. Run `supabase/migrations/20261211000000_create_profiles.sql`.
3. Run `supabase/migrations/20261211000100_create_user_preferences.sql`.
4. Check the result (see below).

Order matters. The second file adds a trigger on `public.profiles`, which the first
file creates.

Details and checks: [migrations.md](migrations.md).

## 4. Check the result

In the SQL Editor:

```sql
-- Both tables exist, and RLS is on.
select relname, relrowsecurity
from pg_class
where relname in ('profiles', 'user_preferences');

-- Policies exist, one pair per table.
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

Expected: two tables with `relrowsecurity = true`, and four policies (select and update
on each table).

## 5. Auth settings to set by hand

Supabase dashboard → **Authentication**:

| Setting | Value for local work | Why |
|---|---|---|
| Site URL | `http://localhost:3000` | Base for email links |
| Redirect URLs | `http://localhost:3000/auth/callback` | Where the email link and Google return |
| Email provider | On (default) | Email and password sign-in |
| Confirm email | On, or off for a personal project | Off means instant sign-in after sign-up |
| Password minimum length | 8 or more | Matches the app validation |

For production later, add the real site URL and its `/auth/callback` to the same lists.

## 6. Email limits on the free plan

The built-in email sender is rate limited (a few messages per hour) and is meant for
testing. Password reset and confirmation mails may arrive slowly or not at all. Do not add
a paid email provider in Stage 1.

Fallbacks that cost nothing:

- Create the owner account with **Confirm email** off, then sign in directly.
- Ask Supabase to resend a confirmation from the dashboard → Authentication → Users.
- Set a password for a user from the dashboard and sign in with email and password.

## 7. Free-plan limits that matter now

| Limit | Effect on Stage 1 |
|---|---|
| Project pauses after about one week with no activity | The first request after a pause is slow or fails. Open the dashboard to wake it |
| 500 MB database | Profiles and preferences are tiny. Not a concern |
| Two active projects | One project is enough |
| No scheduled backups | See [backups.md](backups.md) |

Limits change. Check the Supabase pricing page before you rely on a number.
