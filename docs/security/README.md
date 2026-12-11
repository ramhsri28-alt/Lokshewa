# Security

**No security control is implemented yet.** This page states the rules the
implementation must meet at each stage.

## Rules

1. Secrets live in environment variables only. Never in code, a commit, a test fixture,
   a markdown file or a chat message.
2. `.env` files are git-ignored. `.env.example` lists variable **names** with no values.
3. Supabase service-role keys are used on the server only. They never reach the browser.
4. Row-level security is on for every table that holds user data, before a feature uses it.
5. Every API route checks the session. No route is public unless it is declared public.
6. Authorization is checked on the server. A hidden button is not access control.
7. Uploaded files: check type and size on the server, use private buckets, use signed URLs.
8. Uploaded content is untrusted. Extract text safely, never execute it.
9. AI prompts never include secrets, and never include another user's content.
10. Personal data is minimal: study content and progress. No national ID or payment data.
11. A user can delete their data, files included.
12. Logs never contain a key, a full prompt with personal content, or a full file body.

## Data classification

| Class | Examples | Handling |
|---|---|---|
| Secret | API keys, service role key | Environment only, server only |
| Personal | Email, notes, attempts | Row-level security, private bucket, deletable |
| Public | Syllabus citations, official rule values | May be shown, must cite the source |

## Stage coverage

| Stage | Security work |
|---|---|
| 1 | Session handling, secrets policy, first RLS policies |
| 3 | Private storage, upload validation |
| 5 | OMR image handling and retention |
| 6 | Key isolation, prompt boundary, per-user AI memory |
| 9 | Job authentication, no public job trigger |
| 10 | Full RLS and access review, restore drill, known-limits list |
