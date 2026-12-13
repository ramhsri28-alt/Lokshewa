# Current Affairs module

Verified RSS/Atom collection, deduplication, deterministic categorisation,
owner-only source management and optional AI enrichment for the Current
Affairs page (`/current-affairs`). This module is the repository's Stage 7
content, implemented as the requested Stage 6 task.

## Files

| File | Purpose |
|---|---|
| `url-security.ts` | Feed-URL validation and SSRF protection: http/https only, no credentials, no non-default ports, localhost/private/link-local hosts refused, DNS answers must all be public, redirect hops revalidated. |
| `fetch-feed.ts` | Fetch with manual redirects (max 3), 10 s timeout, 2 MiB cap, ETag/Last-Modified conditional requests, feed content-type check. |
| `parse-feed.ts` | RSS 2.0, RSS 1.0/RDF and Atom parsing. Malformed or non-feed XML raises a typed error; invalid dates become `null`. |
| `classify.ts` | Deterministic weighted keyword rules (English + Nepali). Title hits count double; below the minimum score or on a tie the article stays `uncategorized`. |
| `cluster.ts` | Story clustering: same language, within 48 hours, shared distinctive token, Jaccard ≥ 0.6 and containment ≥ 0.85. |
| `collect.ts` | Per-source collection with error isolation, source health writes, run records and clustering assignment. |
| `source-service.ts` | Owner-checked source create/update/reorder. |
| `enrich.ts` | Optional AI summaries through the Stage 5 gateway. A no-op with a clear reason when no real provider is configured. |
| `index.ts` | Public exports. |

Database access lives in `services/database/news-repository.ts`; HTTP entry
points live in `apps/web/app/api/v1/current-affairs/`; the page and source
manager live in `apps/web/app/current-affairs/` and
`apps/web/components/current-affairs/`.

## Categories

`nepal_governance`, `economy_development`, `international_affairs`,
`science_technology`, `environment_disasters`,
`education_health_society`, `important_events`, `uncategorized`.
These are general editorial groupings only. No category claims an official
PSC syllabus mapping.

## Deduplication

Three layers, strongest first: unique `canonical_url`; unique
`(source_id, guid)` for entries that carry a GUID; and story clustering for
substantially similar headlines. Original rows and their source attribution
are never merged away — clustering only sets a shared `cluster_id`.

## Limits

All bounds are in `shared/constants/current-affairs.ts` (`NEWS_LIMITS`):
10 s per-request timeout, 2 MiB response cap, 3 redirects, concurrency 4,
60 entries per feed, manual refresh 3 per 10 minutes per owner, and the
cluster thresholds above.

## Scheduling

There is deliberately **no scheduler in this stage**. Collection runs only
when the owner presses "Refresh now" on `/dashboard/sources` (or calls the
collect API). A future scheduled worker can reuse `collectAllSources`
unchanged; it must add its own authentication, locking and rate limits —
see `docs/current-affairs/`.
