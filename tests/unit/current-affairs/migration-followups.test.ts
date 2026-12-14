import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationFile = '20261220000000_add_current_affairs_followups.sql';
const sql = readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations', migrationFile),
  'utf8',
);
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');
const lower = code.toLowerCase();

describe('current affairs follow-up migration', () => {
  it('records the owner once and keeps a fallback for an unclaimed project', () => {
    expect(lower).toContain('create table if not exists public.app_owners');
    expect(lower).toContain('alter table public.app_owners enable row level security');
    expect(lower).toContain('app_owners_read_self');
    expect(lower).toContain('create or replace function public.is_app_owner()');
    expect(lower).toContain('not exists (select 1 from public.app_owners)');
    expect(lower).toContain('create or replace function public.claim_app_owner()');
    expect(lower).toContain('v_first is distinct from v_uid');
    expect(lower).toContain('grant execute on function public.claim_app_owner() to authenticated');
    expect(lower).not.toContain('grant insert on table public.app_owners');
  });

  it('adds source health detail with range checks', () => {
    for (const column of ['last_duration_ms', 'last_entries_seen', 'notes']) {
      expect(lower, column).toContain(column);
    }
    expect(lower).toContain('news_sources_last_duration_range');
    expect(lower).toContain('news_sources_last_entries_range');
    expect(lower).toContain('news_sources_notes_length');
  });

  it('adds retention and an optional syllabus link without deleting rows', () => {
    expect(lower).toContain('add column if not exists archived_at');
    expect(lower).toContain('news_articles_live_published_idx');
    expect(lower).toContain('add column if not exists syllabus_topic_id uuid');
    expect(lower).toContain('references public.topics (id) on delete set null');
    expect(lower).not.toContain('delete from public.news_articles');
  });

  it('creates private bookmarks with four own-row policies', () => {
    expect(lower).toContain('create table if not exists public.news_bookmarks');
    expect(lower).toContain('constraint news_bookmarks_unique unique (user_id, article_id)');
    expect(lower).toContain('news_bookmarks_select_own');
    expect(lower).toContain('news_bookmarks_insert_own');
    expect(lower).toContain('news_bookmarks_update_own');
    expect(lower).toContain('news_bookmarks_delete_own');
    expect(lower).toContain('alter table public.news_bookmarks enable row level security');
    expect(lower).toContain('grant select, insert, update, delete on table public.news_bookmarks to authenticated');
    expect(lower).not.toContain('to anon');
  });

  it('seeds five new verified Nepal feeds as enabled', () => {
    const verified = [
      'https://www.ratopati.com/feed',
      'https://www.himalkhabar.com/feed',
      'https://kathmandupost.com/rss',
      'https://nepalitimes.com/feed/',
      'https://english.onlinekhabar.com/feed',
    ];
    for (const url of verified) expect(sql, url).toContain(url);

    const start = code.indexOf('insert into public.news_sources');
    const end = code.indexOf('on conflict (feed_url) do nothing;', start);
    const block = code.slice(start, end);
    const enabledRows = (block.match(/'enabled'/g) ?? []).length;
    expect(enabledRows).toBe(5);
  });

  it('keeps failed feeds on a disabled watch list with a reason', () => {
    const watch = [
      'https://ekantipur.com/rss',
      'https://thehimalayantimes.com/feed/',
      'https://venturebeat.com/category/ai/feed/',
      'https://blog.google/technology/ai/rss/',
      'https://annapurnapost.com/feed',
      'https://myrepublica.nagariknetwork.com/feed',
      'https://nagariknews.nagariknetwork.com/feed',
      'https://nepalnews.com/feed',
    ];
    for (const url of watch) expect(sql, url).toContain(url);
    const disabledRows = (code.match(/'disabled'/g) ?? []).length;
    expect(disabledRows).toBeGreaterThanOrEqual(watch.length);
    expect(lower).toContain('watch list');
  });
});
