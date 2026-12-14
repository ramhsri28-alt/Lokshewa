# Current Affairs follow-ups — verification record

Date: 2026-12-14. Project: `tgbmlffathagthldwzrq`. Branch: `main`.
Starting commit: `bd151b2f843aa70be84c3a133a039f114351cc4a`.

This record covers the follow-up work after the Stage 6 Current Affairs
implementation. It says what was run, what passed, and what was not checked.

## What was built

| Idea | State |
|---|---|
| Scheduled collection | Prepared only. `runScheduledCollection` adds a minimum interval and a single-run check. `workerTokenIsValid` is ready for a token guard. No timer runs and no route uses the token. |
| Source health levels | Done. Health is derived from the last result, the last success time and failures in a row. Response time and entry counts are stored. |
| Stale-news banner | Done. It shows when no collection has run, or when the last success is older than 24 hours. |
| Bookmarks | Done. Private `news_bookmarks` table with four own-row policies, a card button and a "Saved only" filter for the loaded page. |
| Manual syllabus tagging | Column and owner-only endpoint done. No picker, because the syllabus tree has no verified topics. |
| Weekly and monthly review | Done. A 7-day and 30-day digest with real per-category counts. |
| Feed watch list | Done. Eight failed feeds seeded disabled with the reason in a note, and a "Not collected" filter. |
| More Nepali coverage | Done. Five more feeds verified live and seeded enabled. |
| Batch AI enrichment | Done. Owner-only batch of at most five articles, a small button for three, and a summary counter. Live AI is still not configured. |
| Retention | Done. Archive action for articles older than 180 days. Rows and links are kept. |
| Story clusters on screen | Done. The first card names the other publishers and the other reports sit in a collapsed block. |
| Recorded owner row | Done. `app_owners` plus `claim_app_owner()`. Ownership no longer moves when accounts are recreated. |

## Database

Migration `20261220000000_add_current_affairs_followups.sql` was applied with
`npx supabase db push --remote tgbmlffathagthldwzrq --yes`. `migration list`
then showed local and remote at `20261220000000` for all eleven migrations.

Checked against the live project:

- `news_sources`: **23 enabled, 8 disabled** and no archived rows. The five new
  feeds are enabled at priority 190–230; the eight watch-list feeds are
  disabled at priority 1000–1070.
- `app_owners` and `news_bookmarks` exist and respond on the REST endpoint.
- `news_sources.last_duration_ms`, `last_entries_seen` and `notes` exist.
- `news_articles.archived_at` and `syllabus_topic_id` exist (`news_articles` is
  empty at the time of this check).
- An anonymous read of `news_bookmarks` is refused with HTTP 401 and code
  `42501`; there is no grant to `anon`.

Not checked live: `claim_app_owner()` with a real account, and bookmark row
isolation between two users. The project had no accounts at verification time.
Both rules are covered by unit tests and by the migration policies.

## Feed verification

Five candidate feeds were fetched with `curl` on 2026-12-14, then fetched and
parsed again through this project's own `fetchFeedXml` and `parseFeed` in a
temporary test (deleted afterwards):

| Feed | Result through our code |
|---|---|
| `https://www.ratopati.com/feed` | HTTP 200, 30 entries |
| `https://www.himalkhabar.com/feed` | HTTP 200, 5 entries |
| `https://kathmandupost.com/rss` | HTTP 200, 40 entries (server sends `text/html` with an RSS body) |
| `https://nepalitimes.com/feed/` | HTTP 200, 30 entries |
| `https://english.onlinekhabar.com/feed` | HTTP 200, 20 entries |

Failed candidates from the same round were seeded disabled, not enabled:
Annapurna Post (404), Republica (404), Nagarik News (301 to a 404) and
Nepalnews (403).

## Checks run

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck --workspace @loksewa/web` | exit 0 |
| Lint | `npm run lint --workspace @loksewa/web` | exit 0 |
| Current-affairs tests | `vitest run tests/unit/current-affairs tests/unit/database/migration-order.test.ts` | 14 files, **137 passed** |
| Full test suite | `npm run test --workspace @loksewa/web` | 66 files, **655 passed, 1 failed** |
| The same env test in a clean environment | `env -i … vitest run tests/unit/config/env.test.ts` | **11 passed** |
| Production build | `npm run build --workspace @loksewa/web` | exit 0, `/current-affairs` and `/dashboard/sources` built |

The single full-suite failure is
`tests/unit/config/env.test.ts > throws on read when the process has no values`.
It fails because this shell exports secret environment variables, so the
"no values" case cannot happen here. The same file passes 11/11 with
`env -i`, exactly as in the Stage 6 record. It is not a regression.

## Not verified

- **Scheduled collection.** No scheduler exists and no service credential is
  approved. App code still never reads the service-role key.
- **Live AI batch.** No `AI_*` secret is configured. The batch action was not
  run against a provider; the no-provider path is covered by the existing
  enrichment tests.
- **Signed-in browser use.** The preview cannot complete sign-in. The new
  banner, digest, grouping, bookmark button, health badges and retention
  button were not viewed in a browser. They are covered by render tests and by
  a passing production build only.
- **Owner claim.** No accounts existed to test it.
- **Retention on real rows.** `news_articles` was empty, so the archive action
  changed no rows.
