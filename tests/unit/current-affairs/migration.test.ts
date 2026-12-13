import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationFile = '20261219000000_create_current_affairs.sql';
const sql = readFileSync(
  path.resolve(__dirname, '../../../supabase/migrations', migrationFile),
  'utf8',
);
const code = sql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');
const lower = code.toLowerCase();

const VERIFIED_FEEDS = [
  'https://feeds.bbci.co.uk/nepali/rss.xml',
  'https://www.onlinekhabar.com/feed',
  'https://www.setopati.com/feed',
  'https://english.khabarhub.com/feed/',
  'https://www.nrb.org.np/feed/',
  'https://feeds.bbci.co.uk/news/world/rss.xml',
  'https://www.aljazeera.com/xml/rss/all.xml',
  'https://www.theguardian.com/world/rss',
  'https://feeds.npr.org/1004/rss.xml',
  'https://asia.nikkei.com/rss/feed/nar',
  'https://feeds.arstechnica.com/arstechnica/index',
  'https://techcrunch.com/feed/',
  'https://www.technologyreview.com/topic/artificial-intelligence/feed',
  'https://www.theverge.com/rss/index.xml',
  'https://www.nature.com/nature.rss',
  'https://www.sciencenews.org/feed',
  'https://www.nasa.gov/feed/',
  'https://www.cnbc.com/id/10001147/device/rss/rss.html',
];

const FAILED_FEEDS = [
  'https://ekantipur.com/rss',
  'https://thehimalayantimes.com/feed/',
  'https://venturebeat.com/category/ai/feed/',
];

describe('current affairs migration', () => {
  it('creates the four tables', () => {
    for (const table of ['news_sources', 'news_articles', 'news_collection_runs', 'news_refresh_limits']) {
      expect(lower, table).toContain(`create table if not exists public.${table}`);
    }
  });

  it('enables row level security on every new table', () => {
    for (const table of ['news_sources', 'news_articles', 'news_collection_runs', 'news_refresh_limits']) {
      expect(lower, table).toContain(`alter table public.${table} enable row level security`);
    }
  });

  it('lets signed-in users read, and only the owner write', () => {
    expect(lower).toContain('news_sources_signed_in_read');
    expect(lower).toContain('news_sources_owner_write');
    expect(lower).toContain('news_articles_signed_in_read');
    expect(lower).toContain('news_articles_owner_write');
    expect(lower).toContain('news_runs_signed_in_read');
    expect(lower).toContain('news_runs_owner_write');
    expect(lower.match(/public\.is_app_owner\(\)/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it('has no write policy for ordinary authenticated users', () => {
    // The only authenticated grants are the two functions.
    expect(lower).toContain('grant execute on function public.is_app_owner() to authenticated');
    expect(lower).toContain('grant execute on function public.consume_news_refresh');
    expect(lower).not.toContain('grant all');
    expect(lower).not.toContain('to anon');
  });

  it('defines the owner rule as the first account only', () => {
    expect(lower).toContain('order by owner_row.created_at asc, owner_row.id asc');
    expect(lower).toContain('auth.uid() = (');
  });

  it('guards the refresh limit behind the caller check', () => {
    expect(lower).toContain('p_user_id is distinct from auth.uid()');
    expect(lower).toContain('42501');
  });

  it('prevents duplicate articles by canonical address and by source entry id', () => {
    expect(lower).toContain('news_articles_canonical_url_unique_idx');
    expect(lower).toContain('news_articles_source_guid_unique_idx');
    expect(lower).toContain('news_sources_feed_url_unique_idx');
  });

  it('has the eight categories in a check constraint', () => {
    for (const category of [
      'nepal_governance', 'economy_development', 'international_affairs',
      'science_technology', 'environment_disasters', 'education_health_society',
      'important_events', 'uncategorized',
    ]) {
      expect(code, category).toContain(category);
    }
  });

  it('indexes article date, category, language and source queries', () => {
    for (const index of [
      'news_articles_published_idx',
      'news_articles_category_published_idx',
      'news_articles_language_published_idx',
      'news_articles_source_published_idx',
    ]) {
      expect(lower, index).toContain(index);
    }
  });

  it('seeds only feeds verified live, all enabled', () => {
    for (const url of VERIFIED_FEEDS) {
      expect(sql, url).toContain(url);
    }
    const seedBlock = sql.split('insert into public.news_sources')[1] ?? '';
    const enabledCount = (seedBlock.match(/'enabled'/g) ?? []).length;
    expect(enabledCount).toBe(VERIFIED_FEEDS.length);
  });

  it('never seeds failed feed candidates', () => {
    for (const url of FAILED_FEEDS) {
      expect(sql, url).not.toContain(url);
    }
  });

  it('stores no full article body column', () => {
    expect(lower).not.toContain('body_html');
    expect(lower).not.toContain('content_html');
    expect(lower).toContain('ai_summary');
    expect(lower).toContain('description');
  });
});
