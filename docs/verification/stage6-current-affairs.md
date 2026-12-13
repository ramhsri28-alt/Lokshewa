# Stage 6 (repository Stage 7) — Current Affairs verification

Date: 2026-12-13. Starting commit:
`3bdafeefce4ed66d5c626ca4f196b8eed35f0825`. Scope: verified RSS/Atom
collection, deduplication/clustering, deterministic categories, owner-only
source management, manual refresh, `/current-affairs` UI and optional AI
enrichment. No deployment, no scheduler, no new Supabase project, no
Stage 7/8 work (Progress/Revision and Background Agent remain pending).

## What was built

- Migration `20261219000000_create_current_affairs.sql`: `news_sources`,
  `news_articles`, `news_collection_runs`, `news_refresh_limits`,
  `is_app_owner()` and `consume_news_refresh()`; RLS on every table;
  signed-in read, owner-only writes; 18 verified feeds seeded enabled.
- Module `modules/current-affairs/`: SSRF-safe URL validation and DNS
  checks, conditional fetching with manual redirects, timeout/size/
  concurrency limits, RSS/RDF/Atom parsing, deterministic classification,
  link/GUID deduplication and story clustering, per-source error
  isolation, source health and run records.
- APIs: article list (signed-in); source list/create/edit/reorder/
  archive/validate (owner); manual collect (owner, rate-limited,
  running-run guard); optional enrich (signed-in).
- UI: `/current-affairs` explorer (search, category/date/language/source
  filters, pagination, loading/empty/error/no-results states) and
  `/dashboard/sources` owner console (CRUD, validate, reorder, health,
  recent runs, manual refresh).
- Tests: 11 files / 106 tests under `tests/unit/current-affairs/`, plus an
  updated migration-order test. The shared fake Supabase client in
  `tests/unit/library/fake-library-supabase.ts` was extended (range/count,
  multi-column order, unique generated ids, PostgREST-style upsert return).

## Owner mechanism

No admin role existed. `is_app_owner()` returns true for the authenticated
user whose id equals the earliest `auth.users` row (`created_at`, then
id). The same rule is enforced in RLS write policies and by the API guard
`requireNewsOwner()`. It is deliberately not an allowlist of emails and no
other account is promoted. Limitation: if the earliest account is ever
deleted, ownership passes to the next-earliest account — acceptable for
this single-user application; revisit if multi-admin support is needed.

## Feed verification (live, 2026-12-13)

18 endpoints returned HTTP 200 with an XML body containing parseable
entries and were seeded enabled: BBC Nepali, Onlinekhabar, Setopati,
Khabarhub English, Nepal Rastra Bank, BBC World, Al Jazeera, The Guardian
World, NPR World, Nikkei Asia, Ars Technica, TechCrunch, MIT Technology
Review AI, The Verge, Nature News, Science News, NASA, CNBC. Exact URLs
are in `docs/current-affairs/README.md`.

Excluded, with reasons recorded there: Kantipur (403), The Himalayan
Times (404), VentureBeat AI (429), Google AI Blog (redirect chain then
failure). PSC, Ministry of Finance, MoFA, Election Commission, NSO and
Nepal Law Commission publish no discoverable RSS/Atom feed; none was
invented or scraped.

## Remote database verification

Migration 10 was applied to `tgbmlffathagthldwzrq` with
`supabase db push --remote --yes` and confirmed in `migration list`.

- `news_sources` holds exactly the 18 seeded enabled sources.
- Anonymous (publishable-key) reads return no rows under RLS.
- With two temporary accounts created through the supported admin API
  (then deleted; user count back to 0): the first account is
  `is_app_owner() = true` and inserted/updated/deleted a test source
  (201); the second account is `false` and its insert was refused (403).
  `consume_news_refresh` returned `{allowed: true, hits: 1, limit: 3}`.
- Live collection probe (temporary test, removed afterwards): BBC World
  fetched 29 entries → 29 inserted; immediate second run → 0 inserted,
  29 duplicates. Probe articles and health stamps were deleted/reset;
  `news_articles` is back to 0 rows.

## Automated checks (actually run)

- `npm run typecheck` — passed.
- `npm run lint` — passed (one effect-deferral fix in the explorer).
- `npm test` — 630 passed, 1 failed, 631 total (64 files). The single
  failure is `tests/unit/config/env.test.ts` "throws on read when the
  process has no values": this shell injects the project's secret env
  vars, so `getPublicEnv()` legitimately does not throw. Re-run with a
  clean environment (`env -i` with empty public values): 11/11 passed.
  Not a Stage 6 regression.
- `npm run build` — passed; `/current-affairs` and `/dashboard/sources`
  are in the route table.

## Not verified live

- No AI provider credentials are configured (`AI_*` absent), so live AI
  enrichment could not be exercised. The no-provider path was verified by
  test (honest "not configured", nothing stored); the mock-provider path
  is covered by unit tests and is labelled as test output.
- Signed-in browser interaction (submit flows) could not be exercised
  through the Freebuff preview (known Server Actions limitation from
  earlier stages). Server authorization was verified live through the
  REST/RPC API instead, and the UI is covered by render/unit tests.
- Telebot was inspected read-only as the reference implementation; it was
  not modified. Its dashboard news page is read-only, which is why this
  stage builds the source-management console here.

## Limitations

- Manual refresh only; no cron/scheduler by design. News does not update
  automatically while the app is not running.
- Official Nepal sources without feeds are absent until a real feed exists.
- Categories are editorial groupings, not a verified PSC syllabus mapping.
- Feed availability and terms can change; health status is shown per
  source and failed feeds never delete earlier articles.
