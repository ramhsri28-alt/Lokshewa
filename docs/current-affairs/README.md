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

RLS is enabled on all news tables. Signed-in users may read sources and
articles; only the application owner may write. `is_app_owner()` reads the
recorded owner from `app_owners`. While that table is empty it falls back to
the earliest `auth.users` row, and `claim_app_owner()` pins that account on
the first visit to source management, so ownership no longer moves when
accounts are recreated. See the verification report for the reasoning.

Follow-up migration `20261220000000_add_current_affairs_followups.sql` adds:

| Change | Contents |
|---|---|
| `app_owners` | One recorded owner row. Readable only by that user; written only by `claim_app_owner()`. |
| `news_sources` columns | `last_duration_ms`, `last_entries_seen`, `notes` with range checks. |
| `news_articles` columns | `archived_at` for retention, `syllabus_topic_id` for an optional manual topic link (`on delete set null`). |
| `news_bookmarks` | Private per-user read-later rows, one per user and article, with four own-row policies. |
| Seeds | Five more verified Nepal feeds, plus a disabled watch list of eight failed feeds with the failure note. |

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

Five more feeds were verified live on 2026-12-14 and seeded enabled, so Nepal
coverage is now nine sources (four Nepali, five English):

| Source | Feed URL |
|---|---|
| Ratopati | `https://www.ratopati.com/feed` |
| Himal Khabar | `https://www.himalkhabar.com/feed` |
| The Kathmandu Post | `https://kathmandupost.com/rss` |
| Nepali Times | `https://nepalitimes.com/feed/` |
| Onlinekhabar English | `https://english.onlinekhabar.com/feed` |

The Kathmandu Post sends `text/html` with an RSS body. The fetcher accepts
that shape and the parser still refuses a real HTML page with a clear error.

Eight failed feeds are seeded **disabled** as a watch list, each with the
reason in its note: Kantipur (403), The Himalayan Times (404), VentureBeat AI
(429), Google AI Blog (redirect then failure), Annapurna Post (404), Republica
(404), Nagarik News (redirect to 404) and Nepalnews (403). They are never
collected until the owner tests one and enables it.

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
6. **Health** — each row shows last status, last successful fetch, the latest
   error, the check duration, the entry count and a derived level: healthy,
   degraded, failing, untested or inactive. A feed that answers with zero
   entries is flagged as a warning.
7. **Check all sources** — fetch and parse every non-archived feed without
   saving an article. It writes health and timing, and does not use the
   refresh limit.
8. **Watch list filter** — the "Not collected" view shows disabled feeds and
   the reason in their note. A failed feed can be retested, then enabled when
   it works.
9. **Archive old articles** — marks articles older than 180 days as archived.
   Headline, link and dates stay; they only leave the default list.

## Manual collection

**Refresh now** on `/dashboard/sources` (owner only) collects from every
enabled source with a concurrency limit, updates each source's health, and
records a run. One broken feed never stops the others and never deletes
earlier articles. Refresh is limited to 3 per 10 minutes per user and a
second refresh is refused while one is already running. The response
reports attempted/succeeded/failed sources and inserted/duplicate
articles per source.

## Reading and review

`/current-affairs` shows a warning when the last successful collection is more
than 24 hours old, or when no collection has run. A review digest shows real
per-category counts for the last 7 or 30 days. Stories that describe the same
event are grouped: the first card names the other publishers, and the other
reports sit in a collapsed block. Every reader can save an article to a
private read-later list (`news_bookmarks`) and filter the loaded page to saved
items only. No count, date or bookmark is invented.

## AI enrichment

Optional, through the existing Stage 5 gateway only. With no provider
configured the module works fully and enrichment returns an honest
"AI is not configured" result. AI summaries are stored separately
(`ai_summary`, `ai_key_facts`, `ai_provider`, `ai_model`) and labelled in
the UI; publisher text is never overwritten. Mock-provider output is
marked `[Test provider - not real AI output]`. No MCQs are generated from
news in this stage. The owner can enrich the newest three articles in one
small batch; the source manager shows how many articles carry a summary as a
simple cost counter.

## Limitations and future scheduling

- No automatic updates: collection happens only on owner refresh.
- Scheduled collection is prepared, not running. `runScheduledCollection` adds
  a minimum interval and a single-run check, and `workerTokenIsValid` is ready
  for a token guard. No timer calls it, and no route uses the token, because
  the app has no service credential and app code never reads the service-role
  key. A worker needs that decision, a stored token and a daily cost limit
  first.
- The optional syllabus link has a column and an owner-only endpoint, but no
  picker: the syllabus tree has no verified topics yet.
- Retention archives rows; it never deletes them, so storage grows.
- Official Nepal sites without feeds are absent by design; add them only
  when a real feed appears and validates.
- Feeds can change or block bots at any time; source health surfaces this.
