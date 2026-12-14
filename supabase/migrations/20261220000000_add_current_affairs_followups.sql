-- Current Affairs follow-ups
--
-- 1. A stable owner record instead of "earliest account forever".
-- 2. Source health detail: response time, entries seen and a note per source.
-- 3. Article retention: an archived_at marker. Rows are never deleted.
-- 4. Optional manual syllabus-topic tagging on an article.
-- 5. Per-user article bookmarks with their own row-level security.
-- 6. Five more live-verified Nepal feeds, and a disabled watch list of feeds
--    that failed verification. A failed feed is never seeded active.
--
-- Forward only: never edit this file after it is applied.

-- 1. A stable owner ----------------------------------------------------------
--
-- Stage 6 used "the first auth.users row" as the owner rule. That rule is
-- fragile: deleting and recreating the first account silently moves
-- ownership. This table records the owner once. While it is empty the old
-- rule still applies, so an existing project keeps working, and the first
-- owner visit pins the row through claim_app_owner().

create table if not exists public.app_owners (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  constraint app_owners_note_length check (note is null or char_length(note) <= 500)
);

comment on table public.app_owners is
  'The single application owner. Nobody can write it through the API; the owner is pinned by claim_app_owner() and changed only by a migration.';

insert into public.app_owners (user_id, note)
select u.id, 'Recorded as the owner when the owner table was introduced.'
from auth.users u
order by u.created_at asc, u.id asc
limit 1
on conflict (user_id) do nothing;

alter table public.app_owners enable row level security;

revoke all on table public.app_owners from anon;

drop policy if exists app_owners_read_self on public.app_owners;
create policy app_owners_read_self
  on public.app_owners for select
  to authenticated
  using (user_id = (select auth.uid()));

grant select on table public.app_owners to authenticated;

-- The owner is a recorded row. While no row exists, the earliest account is
-- still the owner, so an unclaimed project does not lose its owner.
create or replace function public.is_app_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then false
    when exists (select 1 from public.app_owners o where o.user_id = auth.uid()) then true
    else (
      not exists (select 1 from public.app_owners)
      and auth.uid() = (
        select u.id
        from auth.users u
        order by u.created_at asc, u.id asc
        limit 1
      )
    )
  end;
$$;

comment on function public.is_app_owner() is
  'True only for the recorded owner account. Falls back to the earliest account while no owner is recorded.';

revoke execute on function public.is_app_owner() from public, anon;
grant execute on function public.is_app_owner() to authenticated;

create or replace function public.claim_app_owner()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_first uuid;
begin
  if v_uid is null then
    return false;
  end if;

  if exists (select 1 from public.app_owners o where o.user_id = v_uid) then
    return true;
  end if;

  if exists (select 1 from public.app_owners) then
    return false;
  end if;

  select u.id into v_first
  from auth.users u
  order by u.created_at asc, u.id asc
  limit 1;

  if v_first is distinct from v_uid then
    return false;
  end if;

  insert into public.app_owners (user_id, note)
  values (v_uid, 'Claimed as the owner account on first visit to source management.')
  on conflict (user_id) do nothing;

  return true;
end;
$$;

comment on function public.claim_app_owner() is
  'Pins the earliest account as the owner when no owner is recorded. Refuses every other user.';

revoke execute on function public.claim_app_owner() from public, anon;
grant execute on function public.claim_app_owner() to authenticated;

-- 2. Source health detail ----------------------------------------------------

alter table public.news_sources
  add column if not exists last_duration_ms integer,
  add column if not exists last_entries_seen integer,
  add column if not exists notes text;

alter table public.news_sources
  drop constraint if exists news_sources_last_duration_range;
alter table public.news_sources
  add constraint news_sources_last_duration_range
  check (last_duration_ms is null or (last_duration_ms >= 0 and last_duration_ms <= 600000));

alter table public.news_sources
  drop constraint if exists news_sources_last_entries_range;
alter table public.news_sources
  add constraint news_sources_last_entries_range
  check (last_entries_seen is null or (last_entries_seen >= 0 and last_entries_seen <= 100000));

alter table public.news_sources
  drop constraint if exists news_sources_notes_length;
alter table public.news_sources
  add constraint news_sources_notes_length
  check (notes is null or char_length(notes) <= 500);

comment on column public.news_sources.last_duration_ms is
  'How long the last fetch and parse took. Null means it was never measured.';
comment on column public.news_sources.last_entries_seen is
  'Entries the last fetch returned. Zero on a good feed is a warning sign, not an error.';
comment on column public.news_sources.notes is
  'Free text for the owner, such as why a feed sits on the disabled watch list.';

-- 3. Article retention -------------------------------------------------------

alter table public.news_articles
  add column if not exists archived_at timestamptz;

comment on column public.news_articles.archived_at is
  'Set by the owner retention action. Archived rows keep their headline, link and dates and stay out of the default list.';

create index if not exists news_articles_live_published_idx
  on public.news_articles (published_at desc nulls last)
  where archived_at is null;

create index if not exists news_articles_archived_idx
  on public.news_articles (archived_at)
  where archived_at is not null;

-- 4. Manual syllabus-topic tagging -------------------------------------------
-- Optional and manual. A topic id comes from the verified syllabus tree, so an
-- article can never invent a topic. No syllabus row is created here.

alter table public.news_articles
  add column if not exists syllabus_topic_id uuid
    references public.topics (id) on delete set null;

comment on column public.news_articles.syllabus_topic_id is
  'Optional manual link to a syllabus topic. Never filled by a guess and never called official mapping.';

create index if not exists news_articles_syllabus_topic_idx
  on public.news_articles (syllabus_topic_id)
  where syllabus_topic_id is not null;

-- 5. Per-user bookmarks ------------------------------------------------------

create table if not exists public.news_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  article_id uuid not null references public.news_articles (id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  constraint news_bookmarks_note_length check (note is null or char_length(note) <= 500),
  constraint news_bookmarks_unique unique (user_id, article_id)
);

comment on table public.news_bookmarks is
  'Private read-later list. One row per user and article. A user sees and changes only their own rows.';

create index if not exists news_bookmarks_user_created_idx
  on public.news_bookmarks (user_id, created_at desc);

alter table public.news_bookmarks enable row level security;

revoke all on table public.news_bookmarks from anon;
grant select, insert, update, delete on table public.news_bookmarks to authenticated;

drop policy if exists news_bookmarks_select_own on public.news_bookmarks;
create policy news_bookmarks_select_own
  on public.news_bookmarks for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists news_bookmarks_insert_own on public.news_bookmarks;
create policy news_bookmarks_insert_own
  on public.news_bookmarks for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists news_bookmarks_update_own on public.news_bookmarks;
create policy news_bookmarks_update_own
  on public.news_bookmarks for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists news_bookmarks_delete_own on public.news_bookmarks;
create policy news_bookmarks_delete_own
  on public.news_bookmarks for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 6. Nepal coverage and the disabled watch list ------------------------------
-- Five feeds verified live on 2026-12-14: HTTP 200, XML body, parseable
-- entries. Kathmandu Post sends text/html with an RSS body; the fetcher and
-- the parser both accept that shape.

insert into public.news_sources
  (name, feed_url, site_url, language, region, source_type, status, priority, notes)
values
  ('Ratopati', 'https://www.ratopati.com/feed', 'https://www.ratopati.com', 'ne', 'nepal', 'news', 'enabled', 190, NULL),
  ('Himal Khabar', 'https://www.himalkhabar.com/feed', 'https://www.himalkhabar.com', 'ne', 'nepal', 'news', 'enabled', 200, NULL),
  ('The Kathmandu Post', 'https://kathmandupost.com/rss', 'https://kathmandupost.com', 'en', 'nepal', 'news', 'enabled', 210, NULL),
  ('Nepali Times', 'https://nepalitimes.com/feed/', 'https://nepalitimes.com', 'en', 'nepal', 'news', 'enabled', 220, NULL),
  ('Onlinekhabar English', 'https://english.onlinekhabar.com/feed', 'https://english.onlinekhabar.com', 'en', 'nepal', 'news', 'enabled', 230, NULL)
on conflict (feed_url) do nothing;

-- Failed verification on 2026-12-13 or 2026-12-14. Kept disabled so the owner
-- can retest them later from /dashboard/sources. They are never collected.
insert into public.news_sources
  (name, feed_url, site_url, language, region, source_type, status, priority, last_status, last_error, notes)
values
  ('Kantipur', 'https://ekantipur.com/rss', 'https://ekantipur.com', 'ne', 'nepal', 'news', 'disabled', 1000, 'failed', 'bad_status: The feed returned HTTP 403.', 'Watch list: HTTP 403 (bot protection) on 2026-12-13.'),
  ('The Himalayan Times', 'https://thehimalayantimes.com/feed/', 'https://thehimalayantimes.com', 'en', 'nepal', 'news', 'disabled', 1010, 'failed', 'bad_status: The feed returned HTTP 404.', 'Watch list: HTTP 404 on 2026-12-13.'),
  ('VentureBeat AI', 'https://venturebeat.com/category/ai/feed/', 'https://venturebeat.com', 'en', 'international', 'technology', 'disabled', 1020, 'failed', 'bad_status: The feed returned HTTP 429.', 'Watch list: HTTP 429 (rate limited) on 2026-12-13.'),
  ('Google AI Blog', 'https://blog.google/technology/ai/rss/', 'https://blog.google', 'en', 'international', 'technology', 'disabled', 1030, 'failed', 'bad_status: The feed redirected and then failed.', 'Watch list: redirect then intermittent failure on 2026-12-13.'),
  ('Annapurna Post', 'https://annapurnapost.com/feed', 'https://annapurnapost.com', 'ne', 'nepal', 'news', 'disabled', 1040, 'failed', 'bad_status: The feed returned HTTP 404.', 'Watch list: HTTP 404 on 2026-12-14.'),
  ('Republica', 'https://myrepublica.nagariknetwork.com/feed', 'https://myrepublica.nagariknetwork.com', 'en', 'nepal', 'news', 'disabled', 1050, 'failed', 'bad_status: The feed returned HTTP 404.', 'Watch list: HTTP 404 on 2026-12-14.'),
  ('Nagarik News', 'https://nagariknews.nagariknetwork.com/feed', 'https://nagariknews.com', 'ne', 'nepal', 'news', 'disabled', 1060, 'failed', 'bad_status: The feed redirected to a 404.', 'Watch list: 301 to a 404 on 2026-12-14.'),
  ('Nepalnews', 'https://nepalnews.com/feed', 'https://nepalnews.com', 'en', 'nepal', 'news', 'disabled', 1070, 'failed', 'bad_status: The feed returned HTTP 403.', 'Watch list: HTTP 403 (Cloudflare) on 2026-12-14.')
on conflict (feed_url) do nothing;
