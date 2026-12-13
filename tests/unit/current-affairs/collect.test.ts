import { describe, expect, it, vi } from 'vitest';
import { collectAllSources, collectFromSource } from '@modules/current-affairs/collect';
import type { FetchFeedResult } from '@modules/current-affairs/fetch-feed';
import { FeedFetchError } from '@modules/current-affairs/fetch-feed';
import { listEnabledSources, listNewsArticles } from '@services/database/news-repository';
import { asUser, createNewsFake, makeArticle, makeSource, OWNER_ID } from './fake-news-supabase';

function feedXml(items: Array<{ title: string; link: string; guid?: string; date?: string }>): string {
  const body = items
    .map(
      (item) =>
        `<item><title><![CDATA[${item.title}]]></title><link>${item.link}</link>` +
        `${item.guid ? `<guid>${item.guid}</guid>` : ''}` +
        `<pubDate>${item.date ?? 'Sun, 13 Dec 2026 08:00:00 GMT'}</pubDate>` +
        `<description>Publisher note for ${item.title}</description></item>`,
    )
    .join('');
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${body}</channel></rss>`;
}

function ok(xml: string, etag = '"e1"'): FetchFeedResult {
  return { status: 'ok', xml, httpStatus: 200, etag, lastModified: null, finalUrl: 'https://example.com/feed', bytes: xml.length };
}

const S1 = '11111111-1111-4111-8111-111111111111';

async function enabledSource(supabase: import('@supabase/supabase-js').SupabaseClient, id = S1) {
  const listed = await listEnabledSources(supabase);
  return listed.data!.find((s) => s.id === id)!;
}
const S2 = '22222222-2222-4222-8222-222222222222';

function seededFake() {
  return createNewsFake({
    news_sources: [
      makeSource({ id: S1, name: 'Source One', feedUrl: 'https://one.example/feed', status: 'enabled' }),
      makeSource({ id: S2, name: 'Source Two', feedUrl: 'https://two.example/feed', status: 'enabled' }),
      makeSource({ id: '33333333-3333-4333-8333-333333333333', name: 'Paused', feedUrl: 'https://three.example/feed', status: 'disabled' }),
    ],
  });
}

describe('collectFromSource', () => {
  it('stores new articles once and classifies them', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const xml = feedXml([
      { title: 'Nepal parliament passes the annual budget bill', link: 'https://one.example/a?utm_source=x', guid: 'a-1' },
      { title: 'Flood warnings issued after heavy monsoon rain', link: 'https://one.example/b', guid: 'b-1' },
    ]);
    const outcome = await collectFromSource(
      supabase,
      await enabledSource(supabase),
      { fetchXml: async () => ok(xml) },
    );
    expect(outcome.status).toBe('ok');
    expect(outcome.inserted).toBe(2);
    const stored = fake.db.news_articles ?? [];
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({ category: 'nepal_governance' });
    // Source health was written back.
    const sourceRow = (fake.db.news_sources ?? []).find((row) => row.id === S1);
    expect(sourceRow?.last_status).toBe('ok');
    expect(sourceRow?.http_etag).toBe('"e1"');
  });

  it('treats a repeated collection as duplicates, not new rows', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const xml = feedXml([{ title: 'Same story again today here', link: 'https://one.example/a', guid: 'a-1' }]);
    const source = await enabledSource(supabase);
    const first = await collectFromSource(supabase, source, { fetchXml: async () => ok(xml) });
    expect(first.inserted).toBe(1);
    const second = await collectFromSource(supabase, source, { fetchXml: async () => ok(xml) });
    expect(second.inserted).toBe(0);
    expect(second.duplicates).toBeGreaterThanOrEqual(1);
    expect(fake.db.news_articles).toHaveLength(1);
  });

  it('skips duplicate links inside one feed', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const xml = feedXml([
      { title: 'First copy of the story headline', link: 'https://one.example/a', guid: 'g-1' },
      { title: 'Second copy of the story headline', link: 'https://one.example/a?utm_campaign=feed', guid: 'g-2' },
    ]);
    const source = await enabledSource(supabase);
    const outcome = await collectFromSource(supabase, source, { fetchXml: async () => ok(xml) });
    expect(outcome.inserted).toBe(1);
    expect(outcome.duplicates).toBe(1);
  });

  it('records a feed failure without deleting earlier articles', async () => {
    const fake = createNewsFake({
      news_sources: [makeSource({ id: S1, name: 'Source One', feedUrl: 'https://one.example/feed', status: 'enabled', consecutiveFailures: 1 })],
      news_articles: [makeArticle({ id: 'kept-1', source_id: S1, title: 'Kept earlier headline' })],
    });
    const supabase = asUser(fake, OWNER_ID);
    const failing = async (): Promise<never> => {
      throw new FeedFetchError('bad_status', 'The feed returned HTTP 500.', 500);
    };
    const source = await enabledSource(supabase);
    const outcome = await collectFromSource(supabase, source, { fetchXml: failing });
    expect(outcome.status).toBe('failed');
    expect(outcome.error).toContain('500');
    expect(fake.db.news_articles).toHaveLength(1);
    const sourceRow = (fake.db.news_sources ?? []).find((row) => row.id === S1);
    expect(sourceRow?.last_status).toBe('failed');
    expect(sourceRow?.consecutive_failures).toBe(2);
    expect(sourceRow?.last_success_at).toBeNull();
  });

  it('handles a 304 with no new articles', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const notModified = async (): Promise<FetchFeedResult> => ({
      status: 'not_modified',
      xml: null,
      httpStatus: 304,
      etag: '"e1"',
      lastModified: null,
      finalUrl: 'https://one.example/feed',
      bytes: 0,
    });
    const source = await enabledSource(supabase);
    const outcome = await collectFromSource(supabase, source, { fetchXml: notModified });
    expect(outcome.status).toBe('not_modified');
    expect(outcome.inserted).toBe(0);
  });

  it('marks a malformed feed as failed', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const source = await enabledSource(supabase);
    const outcome = await collectFromSource(supabase, source, {
      fetchXml: async () => ok('<html>not a feed</html>'),
    });
    expect(outcome.status).toBe('failed');
    expect(outcome.error).toContain('not_a_feed');
  });
});

describe('collectAllSources', () => {
  it('collects from several sources and isolates one failure', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const fetchXml = vi.fn(async (url: string) => {
      if (url.includes('one.example')) {
        return ok(feedXml([{ title: 'Nepal parliament passes the annual budget bill', link: 'https://one.example/a', guid: 'a-1' }]));
      }
      throw new FeedFetchError('network', 'The feed could not be reached.');
    });
    const report = await collectAllSources(supabase, OWNER_ID, { fetchXml: fetchXml as never });
    expect(report.error).toBeNull();
    expect(report.data?.sourcesAttempted).toBe(2);
    expect(report.data?.sourcesSucceeded).toBe(1);
    expect(report.data?.sourcesFailed).toBe(1);
    expect(report.data?.status).toBe('partial');
    expect(report.data?.articlesInserted).toBe(1);
    // The disabled source was not touched.
    expect(fetchXml).not.toHaveBeenCalledWith(expect.stringContaining('three.example'), expect.anything());
    // The run row is finished, not left running.
    const runs = fake.db.news_collection_runs ?? [];
    expect(runs).toHaveLength(1);
    expect(runs[0]?.status).toBe('partial');
    expect(runs[0]?.finished_at).toBeTruthy();
  });

  it('reports not_modified sources as handled, not failed', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    const fetchXml = async (url: string): Promise<FetchFeedResult> => {
      if (url.includes('one.example')) {
        return { status: 'not_modified', xml: null, httpStatus: 304, etag: '"e1"', lastModified: null, finalUrl: url, bytes: 0 };
      }
      return ok(feedXml([{ title: 'Scientists discover a new deep sea species', link: 'https://two.example/x', guid: 'x-1' }]));
    };
    const report = await collectAllSources(supabase, OWNER_ID, { fetchXml: fetchXml as never });
    expect(report.data?.status).toBe('completed');
    expect(report.data?.sourcesSucceeded).toBe(2);
  });

  it('lists stored articles with their source name', async () => {
    const fake = seededFake();
    const supabase = asUser(fake, OWNER_ID);
    await collectAllSources(supabase, OWNER_ID, {
      fetchXml: (async (url: string) =>
        ok(feedXml([{ title: 'Nepal parliament passes the annual budget bill', link: `${url.replace('feed', 'story')}/1`, guid: 'g-1' }]))) as never,
    });
    const listed = await listNewsArticles(supabase, { limit: 10 });
    expect(listed.data?.articles).toHaveLength(2);
    expect(listed.data?.articles[0]?.sourceName).toBeTruthy();
    expect(listed.data?.articles[0]?.title).toContain('parliament');
  });
});
