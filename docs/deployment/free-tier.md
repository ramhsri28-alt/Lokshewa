# Free-Tier Limits and Their Effect on Design

Figures below are approximate and change often. **Check the provider page before you rely
on a number.**

## Supabase (free)

| Limit | Approximate | Effect on design |
|---|---|---|
| Database size | ~500 MB | Store text, not binary. Notes and questions are small. No bulk PDF storage in the database. |
| File storage | ~1 GB total | Store uploads in a bucket, keep originals only while useful, compress images. |
| Monthly bandwidth | A few GB | Do not serve large PDFs repeatedly; cache and use signed links. |
| Inactivity pause | Project pauses after about a week idle | A manual wake is needed; note it for daily use. |
| Edge function limits | Limited invocations and duration | Keep jobs small and batched. |
| Backups | Limited retention on free tier | Export important study data periodically. |

## Hosting (free tier, candidate)

| Limit | Approximate | Effect on design |
|---|---|---|
| Function duration | Short limit per request | Long PDF or OCR work must be queued, not done in one request. |
| Bandwidth | Monthly cap | Avoid large assets; no unused dependencies. |
| Cold starts | Possible after idle | First request may be slow. Show a loading state. |
| Commercial use | Free tiers may forbid commercial use | This is personal use. Recheck if that changes. |

## AI providers

| Provider | Free allowance | Effect on design |
|---|---|---|
| Gemini | Free tier with per-minute and per-day limits; voice has its own quota | Rate-limit the assistant. Fail with a clear message, not a spinner. |
| OpenRouter | Some free models, limited | Fallback only, documented per model. |
| NVIDIA NIM | Trial credits, not permanent | Treat as optional, not the default. |
| Groq | Free tier with rate limits | Good for fast text, not for long jobs. |

## OCR

Free OCR quotas are small and quality varies. Decision for Stage 3: typed-PDF text
extraction first; OCR only for a specific need (open question Q6).

## Rules this creates

1. Never promise unlimited free processing. Show quota-aware messages.
2. Long work is queued and reports progress.
3. Fallback is visible. Never hide a degraded provider.
4. Keep stored data small: text over images, summaries over full copies.
5. Recheck limits when a stage adds a dependency, and record the date checked here.
