-- Stage 6 - Current Affairs: sources, articles, collection runs, refresh limit
--
-- A shared current-affairs stream collected from verified public RSS/Atom
-- feeds. Articles are public facts, not private user data: every signed-in
-- user may read them. Source management is owner-only. There is no
-- administrator role in this project, so the owner is the first account that
-- was created (the account the owner made by hand in the Auth dashboard).
-- That rule is a function, is_app_owner(), used by every write policy and by
-- the server API. It never grants rights to every signed-in user.
--
-- Boundaries kept by this migration:
--   * RLS is enabled on every new table.
--   * Signed-in users may SELECT articles and sources. A visitor has no
--     policy and cannot read anything through the API.
--   * Only the owner may INSERT, UPDATE or DELETE a source, write a
--     collection run, insert articles, or change a refresh counter. Those
--     writes happen on the server with the signed-in owner's session.
--   * The refresh limit is changed only by consume_news_refresh(), which
--     refuses a user id that does not match the caller's token.
--   * No full article body is stored. Only a headline, the publisher's own
--     short description, the source link and dates. An AI summary, when one
--     is generated later, is stored in its own labelled columns.
--
-- Forward only: never edit this file after it is applied.

-- 1. The owner rule ----------------------------------------------------------

create or replace function public.is_app_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users owner_row
    order by owner_row.created_at asc, owner_row.id asc
    limit 1
  )
  and auth.uid() = (
    select owner_row.id
    from auth.users owner_row
    order by owner_row.created_at asc, owner_row.id asc
    limit 1
  );
$$;

comment on function public.is_app_owner() is
  'True only for the first account created in this project (the owner account). Used for source management.';

revoke execute on function public.is_app_owner() from public, anon;
grant execute on function public.is_app_owner() to authenticated;

-- 2. News sources ------------------------------------------------------------

create table if not exists public.news_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  feed_url text not null,
  site_url text,
  language text not null default 'en',
  region text not null default 'international',
  source_type text not null default 'news',
  status text not null default 'enabled',
  priority integer not null default 100,
  http_etag text,
  http_last_modified text,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_status text,
  last_error text,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint news_sources_name_length check (char_length(btrim(name)) between 2 and 120),
  constraint news_sources_feed_url_length check (char_length(feed_url) between 8 and 2048),
  constraint news_sources_language_allowed check (language in ('ne', 'en')),
  constraint news_sources_region_allowed check (region in ('nepal', 'international', 'official')),
  constraint news_sources_type_allowed check (source_type in ('news', 'technology', 'science', 'official')),
  constraint news_sources_status_allowed check (status in ('enabled', 'disabled', 'archived')),
  constraint news_sources_priority_range check (priority between 1 and 9999),
  constraint news_sources_failure_count check (consecutive_failures >= 0 and consecutive_failures <= 100000),
  constraint news_sources_last_error_length check (last_error is null or char_length(last_error) <= 500),
  constraint news_sources_last_status_length check (last_status is null or char_length(last_status) <= 80)
);

comment on table public.news_sources is
  'RSS/Atom feeds for Current Affairs. Owner-managed. Verified feeds only; a failed feed is never seeded active.';

-- One row per feed address. Trailing-slash differences are handled by the app
-- before insert; this index stops exact duplicates at the database too.
create unique index if not exists news_sources_feed_url_unique_idx
  on public.news_sources (feed_url);

create index if not exists news_sources_status_priority_idx
  on public.news_sources (status, priority, name);

alter table public.news_sources enable row level security;

drop policy if exists news_sources_signed_in_read on public.news_sources;
create policy news_sources_signed_in_read
  on public.news_sources for select
  to authenticated
  using (true);

drop policy if exists news_sources_owner_write on public.news_sources;
create policy news_sources_owner_write
  on public.news_sources for all
  to authenticated
  using (public.is_app_owner())
  with check (public.is_app_owner());

-- 3. News articles -----------------------------------------------------------

create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.news_sources (id) on delete cascade,
  title text not null,
  url text not null,
  canonical_url text not null,
  guid text,
  description text,
  language text not null default 'en',
  category text not null default 'uncategorized',
  category_confidence numeric(4, 3) not null default 0,
  published_at timestamptz,
  collected_at timestamptz not null default now(),
  cluster_id uuid,
  cluster_title text,
  ai_summary text,
  ai_key_facts jsonb,
  ai_provider text,
  ai_model text,
  ai_generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint news_articles_title_length check (char_length(btrim(title)) between 1 and 500),
  constraint news_articles_url_length check (char_length(url) between 8 and 2048),
  constraint news_articles_canonical_length check (char_length(canonical_url) between 8 and 2048),
  constraint news_articles_guid_length check (guid is null or char_length(guid) <= 2048),
  constraint news_articles_description_length check (description is null or char_length(description) <= 2000),
  constraint news_articles_language_allowed check (language in ('ne', 'en')),
  constraint news_articles_category_allowed check (category in (
    'nepal_governance', 'economy_development', 'international_affairs',
    'science_technology', 'environment_disasters', 'education_health_society',
    'important_events', 'uncategorized'
  )),
  constraint news_articles_confidence_range
    check (category_confidence >= 0 and category_confidence <= 1),
  constraint news_articles_ai_summary_length
    check (ai_summary is null or char_length(ai_summary) <= 2000),
  constraint news_articles_ai_facts_shape
    check (ai_key_facts is null or jsonb_typeof(ai_key_facts) = 'array')
);

comment on table public.news_articles is
  'Collected feed entries. Headline, publisher description and source link only; never a full article body.';

-- The same story entry is never stored twice: not by canonical address, and
-- not by source plus entry identifier.
create unique index if not exists news_articles_canonical_url_unique_idx
  on public.news_articles (canonical_url);

create unique index if not exists news_articles_source_guid_unique_idx
  on public.news_articles (source_id, guid)
  where guid is not null;

create index if not exists news_articles_published_idx
  on public.news_articles (published_at desc nulls last, collected_at desc);

create index if not exists news_articles_category_published_idx
  on public.news_articles (category, published_at desc nulls last);

create index if not exists news_articles_language_published_idx
  on public.news_articles (language, published_at desc nulls last);

create index if not exists news_articles_source_published_idx
  on public.news_articles (source_id, published_at desc nulls last);

create index if not exists news_articles_cluster_idx
  on public.news_articles (cluster_id)
  where cluster_id is not null;

create index if not exists news_articles_title_search_idx
  on public.news_articles (title text_pattern_ops);

alter table public.news_articles enable row level security;

drop policy if exists news_articles_signed_in_read on public.news_articles;
create policy news_articles_signed_in_read
  on public.news_articles for select
  to authenticated
  using (true);

drop policy if exists news_articles_owner_write on public.news_articles;
create policy news_articles_owner_write
  on public.news_articles for all
  to authenticated
  using (public.is_app_owner())
  with check (public.is_app_owner());

-- 4. Collection runs ---------------------------------------------------------

create table if not exists public.news_collection_runs (
  id uuid primary key default gen_random_uuid(),
  started_by uuid references public.profiles (id) on delete set null,
  status text not null default 'running',
  sources_attempted integer not null default 0,
  sources_succeeded integer not null default 0,
  sources_failed integer not null default 0,
  articles_seen integer not null default 0,
  articles_inserted integer not null default 0,
  articles_duplicate integer not null default 0,
  articles_skipped integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  constraint news_runs_status_allowed check (status in ('running', 'completed', 'failed', 'partial')),
  constraint news_runs_counts check (
    sources_attempted >= 0 and sources_succeeded >= 0 and sources_failed >= 0
    and articles_seen >= 0 and articles_inserted >= 0
    and articles_duplicate >= 0 and articles_skipped >= 0
  ),
  constraint news_runs_error_length check (error_message is null or char_length(error_message) <= 500)
);

comment on table public.news_collection_runs is
  'One manual or future scheduled collection. Owner-written; signed-in users may read the history.';

create index if not exists news_runs_started_idx
  on public.news_collection_runs (started_at desc);

alter table public.news_collection_runs enable row level security;

drop policy if exists news_runs_signed_in_read on public.news_collection_runs;
create policy news_runs_signed_in_read
  on public.news_collection_runs for select
  to authenticated
  using (true);

drop policy if exists news_runs_owner_write on public.news_collection_runs;
create policy news_runs_owner_write
  on public.news_collection_runs for all
  to authenticated
  using (public.is_app_owner())
  with check (public.is_app_owner());

-- 5. Refresh limit -----------------------------------------------------------
-- One fixed-window counter per owner, like the AI limit in migration 8. The
-- increment is a single statement, so two refreshes at once cannot both
-- pass, and a second write of a running run is refused by the app when a
-- recent running row exists.

create table if not exists public.news_refresh_limits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  window_start timestamptz not null,
  hits integer not null default 0,
  created_at timestamptz not null default now(),
  constraint news_refresh_limits_pkey primary key (user_id, window_start),
  constraint news_refresh_limits_hits_range check (hits >= 0 and hits <= 1000000)
);

comment on table public.news_refresh_limits is
  'Fixed-window manual refresh counter. Private: reached only through consume_news_refresh().';

create index if not exists news_refresh_limits_window_idx
  on public.news_refresh_limits (window_start);

alter table public.news_refresh_limits enable row level security;

-- Deliberately no policy. The function below is the only path.

create or replace function public.consume_news_refresh(
  p_user_id uuid,
  p_window_start timestamptz,
  p_limit integer
)
returns table (allowed boolean, hits integer, "limit" integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
  v_limit integer := greatest(coalesce(p_limit, 0), 0);
begin
  if auth.uid() is null or p_user_id is distinct from auth.uid() then
    raise exception 'consume_news_refresh must be called for the signed-in user' using errcode = '42501';
  end if;

  if p_window_start is null then
    raise exception 'a window start is required' using errcode = '22023';
  end if;

  insert into public.news_refresh_limits (user_id, window_start, hits)
  values (p_user_id, p_window_start, 1)
  on conflict (user_id, window_start) do update
    set hits = public.news_refresh_limits.hits + 1
  returning news_refresh_limits.hits into v_hits;

  return query select (v_hits <= v_limit), v_hits, v_limit;
end;
$$;

revoke execute on function public.consume_news_refresh(uuid, timestamptz, integer) from public, anon;
grant execute on function public.consume_news_refresh(uuid, timestamptz, integer) to authenticated;

-- 6. Verified default sources ------------------------------------------------
-- Only feeds verified live on 2026-12-13 (HTTP 200, XML content type, at
-- least one parseable entry) are seeded, and all start enabled in priority
-- order. Failed candidates (Kantipur 403, The Himalayan Times 404,
-- VentureBeat 429, Google AI Blog redirect failure) and official sites with
-- no RSS/Atom feed (PSC, Ministry of Finance, MoFA, Election Commission,
-- National Statistics Office, Nepal Law Commission) are recorded in the
-- Stage 6 documentation, not seeded.

insert into public.news_sources
  (name, feed_url, site_url, language, region, source_type, status, priority)
values
  ('BBC News नेपाली', 'https://feeds.bbci.co.uk/nepali/rss.xml', 'https://www.bbc.com/nepali', 'ne', 'nepal', 'news', 'enabled', 10),
  ('Onlinekhabar', 'https://www.onlinekhabar.com/feed', 'https://www.onlinekhabar.com', 'ne', 'nepal', 'news', 'enabled', 20),
  ('Setopati', 'https://www.setopati.com/feed', 'https://www.setopati.com', 'ne', 'nepal', 'news', 'enabled', 30),
  ('Khabarhub English', 'https://english.khabarhub.com/feed/', 'https://english.khabarhub.com', 'en', 'nepal', 'news', 'enabled', 40),
  ('Nepal Rastra Bank', 'https://www.nrb.org.np/feed/', 'https://www.nrb.org.np', 'en', 'official', 'official', 'enabled', 50),
  ('BBC World', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'https://www.bbc.com', 'en', 'international', 'news', 'enabled', 60),
  ('Al Jazeera', 'https://www.aljazeera.com/xml/rss/all.xml', 'https://www.aljazeera.com', 'en', 'international', 'news', 'enabled', 70),
  ('The Guardian World', 'https://www.theguardian.com/world/rss', 'https://www.theguardian.com/world', 'en', 'international', 'news', 'enabled', 80),
  ('NPR World', 'https://feeds.npr.org/1004/rss.xml', 'https://www.npr.org', 'en', 'international', 'news', 'enabled', 90),
  ('Nikkei Asia', 'https://asia.nikkei.com/rss/feed/nar', 'https://asia.nikkei.com', 'en', 'international', 'news', 'enabled', 100),
  ('Ars Technica', 'https://feeds.arstechnica.com/arstechnica/index', 'https://arstechnica.com', 'en', 'international', 'technology', 'enabled', 110),
  ('TechCrunch', 'https://techcrunch.com/feed/', 'https://techcrunch.com', 'en', 'international', 'technology', 'enabled', 120),
  ('MIT Technology Review AI', 'https://www.technologyreview.com/topic/artificial-intelligence/feed', 'https://www.technologyreview.com', 'en', 'international', 'technology', 'enabled', 130),
  ('The Verge', 'https://www.theverge.com/rss/index.xml', 'https://www.theverge.com', 'en', 'international', 'technology', 'enabled', 140),
  ('Nature News', 'https://www.nature.com/nature.rss', 'https://www.nature.com', 'en', 'international', 'science', 'enabled', 150),
  ('Science News', 'https://www.sciencenews.org/feed', 'https://www.sciencenews.org', 'en', 'international', 'science', 'enabled', 160),
  ('NASA', 'https://www.nasa.gov/feed/', 'https://www.nasa.gov', 'en', 'international', 'science', 'enabled', 170),
  ('CNBC', 'https://www.cnbc.com/id/10001147/device/rss/rss.html', 'https://www.cnbc.com', 'en', 'international', 'news', 'enabled', 180)
on conflict (feed_url) do nothing;
