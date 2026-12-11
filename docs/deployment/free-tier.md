# Free-Tier Limits and Their Effect on Design

Figures below are approximate and change often. **Check the provider page before you rely
on a number.** Last checked: December 2026.

## Supabase (free)

| Limit | Approximate | Effect on design |
|---|---|---|
| Database size | ~500 MB | Store text, not binary. Notes and questions are small. No bulk PDF storage in the database. |
| File storage | ~1 GB total | Store uploads in a bucket, keep originals only while useful, compress images. |
| Monthly bandwidth | A few GB | Do not serve large PDFs repeatedly; cache and use signed links. |
| Inactivity pause | Project pauses after about a week idle | A manual wake is needed; note it for daily use. |
| Edge function limits | Limited invocations and duration | Keep jobs small and batched. |
| Auth email sending | A few messages per hour with the built-in sender | Password reset and confirmation mails can be slow or blocked. No paid email provider is used. |
| **Backups** | **No scheduled backup and no point-in-time recovery** | Export by hand. See [../setup/backups.md](../setup/backups.md). Do not call a manual export an automatic backup. |
| Active projects | About two | One is enough. A second can hold a restore test. |

## Hosting (free tier, candidate)

Not configured in Stage 1. Nothing is deployed.

| Limit | Approximate | Effect on design |
|---|---|---|
| Function duration | Short limit per request | Long PDF or OCR work must be queued, not done in one request. |
| Bandwidth | Monthly cap | Avoid large assets; no unused dependencies. |
| Cold starts | Possible after idle | First request may be slow. Show a loading state. |
| Commercial use | Free tiers may forbid commercial use | This is personal use. Recheck if that changes. |

## AI providers

Not used yet. Arriving in Stage 6.

| Provider | Free allowance | Effect on design |
|---|---|---|
| Gemini | Free tier with per-minute and per-day limits; voice has its own quota | Rate-limit the assistant. Fail with a clear message, not a spinner. |
| OpenRouter | Some free models, limited | Fallback only, documented per model. |
| NVIDIA NIM | Trial credits, not permanent | Treat as optional, not the default. |
| Groq | Free tier with rate limits | Good for fast text, not for long jobs. |

## OCR

Not used yet. Free OCR quotas are small and quality varies. Decision for Stage 3:
typed-PDF text extraction first; OCR only for a specific need (open question Q6).

## Backup and recovery: the honest position

The owner asked for automatic backup and recovery. The free plan does not include a
scheduled, restorable backup. What exists:

| Option | Automatic? | Free? | Restorable? |
|---|---|---|---|
| Supabase free-plan project data | Kept while the project is active | Yes | Only while the project exists |
| `pg_dump` export you run | No | Yes | Yes, into any Postgres |
| Table CSV export | No | Yes | Partly |
| Migrations in this repository | Yes, with each commit | Yes | Structure only |
| Supabase Pro daily backups | Yes | No | Yes |

Free-compatible fallback: a weekly manual `pg_dump` kept in three rotating copies, plus a
monthly restore check. At Stage 1 the only data is a profile and a preference row, and the
triggers rebuild both.

## Rules this creates

1. Never promise unlimited free processing. Show quota-aware messages.
2. Long work is queued and reports progress.
3. Fallback is visible. Never hide a degraded provider.
4. Keep stored data small: text over images, summaries over full copies.
5. Recheck limits when a stage adds a dependency, and record the date checked here.
6. Never describe a manual export as an automatic backup.
