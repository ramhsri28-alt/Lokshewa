# Current Affairs

Signed-in news stream at `/current-affairs` for Nayab Subba preparation.
Articles are collected from verified RSS/Atom feeds into the shared
Supabase project. Collection is **manual only** in this stage: nothing
updates automatically while the app is not running and no scheduler is
configured.

## Architecture

- `modules/current-affairs/` — URL safety, feed fetching/parsing,
  classification, clustering, collection, source service, optional AI
  enrichment. See its README.
- `services/database/news-repository.ts` — all Supabase queries for the
  `news_*` tables.
- `apps/web/app/api/v1/current-affairs/` — articles list (signed-in),
  source CRUD + validate + reorder + collect + enrich. Every mutation goes
  through `apps/web/lib/api/news-auth.ts` (`requireNewsOwner`).
- `apps/web/app/current-affairs/` and
  `apps/web/components/current-affairs/` — explorer page, article card,
  and the owner source manager at `/dashboard/sources`.

## Database

Migration `20261219000000_create_current_affairs.sql` (applied remotely):

| Table | Contents |
|---|---|
| `news_sources` | Feed definitions plus health: ETag/Last-Modified, last checked/success, last status/error, consecutive failures. Unique `feed_url`. |
| `news_articles` | Collected articles: original headline, canonical URL, GUID, publisher description, language, category + confidence, published/collected dates, cluster id, optional labelled AI fields. Unique `canonical_url`; unique `(source_id, guid)` where a GUID exists. |
| `news_collection_runs` | One row per manual refresh: counts, status, timestamps. Used for the running-run guard and recent-run history. |
| `news_refresh_limits` | Fixed-window counter per user, mutated only by `consume_news_refresh()`. |

RLS is enabled on all four tables. Signed-in users may read sources and
articles; only the application owner may write. `is_app_owner()` identifies
the owner as the earliest `auth.users` row (no admin role existed before
this stage; see the verification report for the full reasoning).

## Categories

General editorial groupings — `nepal_governance`, `economy_development`,
`international_affairs`, `science_technology`, `environment_disasters`,
`education_health_society`, `important_events`, `uncategorized` —
assigned by deterministic weighted keyword rules. Weak or tied evidence
stays `uncategorized`. No category claims official PSC syllabus mapping.

## Verified feeds

Eighteen endpoints were verified live on 2026-12-13 (HTTP 200, XML body,
parseable entries) and are seeded enabled:

| Source | Feed URL |
|---|---|
| BBC News नेपाली | `https://feeds.bbci.co.uk/nepali/rss.xml` |
| Onlinekhabar | `https://www.onlinekhabar.com/feed` |
| Setopati | `https://www.setopati.com/feed` |
| Khabarhub English | `https://english.khabarhub.com/feed/` |
| Nepal Rastra Bank | `https://www.nrb.org.np/feed/` |
| BBC World | `https://feeds.bbci.co.uk/news/world/rss.xml` |
| Al Jazeera | `https://www.aljazeera.com/xml/rss/all.xml` |
| The Guardian World | `https://www.theguardian.com/world/rss` |
| NPR World | `https://feeds.npr.org/1004/rss.xml` |
| Nikkei Asia | `https://asia.nikkei.com/rss/feed/nar` |
| Ars Technica | `https://feeds.arstechnica.com/arstechnica/index` |
| TechCrunch | `https://techcrunch.com/feed/` |
| MIT Technology Review AI | `https://www.technologyreview.com/topic/artificial-intelligence/feed` |
| The Verge | `https://www.theverge.com/rss/index.xml` |
| Nature News | `https://www.nature.com/nature.rss` |
| Science News | `https://www.sciencenews.org/feed` |
| NASA | `https://www.nasa.gov/feed/` |
| CNBC | `https://www.cnbc.com/id/10001147/device/rss/rss.html` |

Failed or excluded during verification:

| Candidate | Reason |
|---|---|
| Kantipur `https://ekantipur.com/rss` | HTTP 403 (bot protection) |
| The Himalayan Times `https://thehimalayantimes.com/feed/` | HTTP 404 |
| VentureBeat AI `https://venturebeat.com/category/ai/feed/` | HTTP 429 |
| Google AI Blog `https://blog.google/technology/ai/rss/` | Redirected to `https://blog.google/innovation-and-ai/technology/ai/rss/` then failed on retest |
| PSC, Ministry of Finance, MoFA, Election Commission, NSO, Nepal Law Commission | No discoverable RSS/Atom feed on the official homepage; nothing was invented or scraped |

Excluded feeds can be added later from `/dashboard/sources` after a live
validation succeeds.

## Managing sources

Owner only, enforced on the server for every operation (the API returns
403 for any other signed-in user):

1. Open `/dashboard/sources`.
2. **Add source** — enter name and feed URL; use **Test feed** to validate
   without saving, then save. The URL is validated server-side (SSRF-safe).
3. **Edit** — change name, feed URL, language, region, source type,
   categories hint, priority, or enabled state.
4. **Reorder** — move sources up/down; order is the collection and display
   order.
5. **Archive** — archived sources are kept for history but never collected.
6. **Health** — each row shows last status, last successful fetch and the
   latest error.

## Manual collection

**Refresh now** on `/dashboard/sources` (owner only) collects from every
enabled source with a concurrency limit, updates each source's health, and
records a run. One broken feed never stops the others and never deletes
earlier articles. Refresh is limited to 3 per 10 minutes per user and a
second refresh is refused while one is already running. The response
reports attempted/succeeded/failed sources and inserted/duplicate
articles per source.

## AI enrichment

Optional, through the existing Stage 5 gateway only. With no provider
configured the module works fully and enrichment returns an honest
"AI is not configured" result. AI summaries are stored separately
(`ai_summary`, `ai_key_facts`, `ai_provider`, `ai_model`) and labelled in
the UI; publisher text is never overwritten. Mock-provider output is
marked `[Test provider - not real AI output]`. No MCQs are generated from
news in this stage.

## Limitations and future scheduling

- No automatic updates: collection happens only on owner refresh.
- Official Nepal sites without feeds are absent by design; add them only
  when a real feed appears and validates.
- Feeds can change or block bots at any time; source health surfaces this.
- A future scheduler (Stage 9 background agent) must add its own service
  authentication, secrets handling, run locking and cost controls before
  reusing `collectAllSources`. Do not expose the collect endpoint to cron
  without that work.
