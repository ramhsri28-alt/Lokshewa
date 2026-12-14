import { describe, expect, it } from 'vitest';
import type { FetchFeedResult } from '@modules/current-affairs/fetch-feed';
import { FeedFetchError } from '@modules/current-affairs/fetch-feed';
import { checkAllSources, checkSource } from '@modules/current-affairs/health-check';
import {
  sourceHealth,
  staleMessage,
  streamIsStale,
  zeroEntriesWarning,
} from '@modules/current-affairs/health';
import { runScheduledCollection, scheduledIsDue, workerTokenIsValid } from '@modules/current-affairs/scheduler';
import { alsoCoveredBy, buildDigest, groupArticlesByCluster } from '@modules/current-affairs/study';
import { latestSuccessfulRun, listEnabledSources } from '@services/database/news-repository';
import type { NewsArticle, NewsSource } from '@shared/types/current-affairs';
import { asUser, createNewsFake, makeSource, OWNER_ID } from './fake-news-supabase';

const T = Date.parse('2026-12-14T09:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

function feedXml(count: number): string {
  const items = Array.from({ length: count }, (_, index) =>
    `<item><title>Story ${index}</title><link>https://example.com/s${index}</link></item>`,
  ).join('');
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${items}</channel></rss>`;
}

function ok(xml: string): FetchFeedResult {
  return { status: 'ok', xml, httpStatus: 200, etag: '"e1"', lastModified: null, finalUrl: 'https://example.com/feed', bytes: xml.length };
}

function article(partial: Partial<NewsArticle> & { id: string }): NewsArticle {
  return {
    sourceId: S1,
    sourceName: 'Source One',
    title: 'A headline',
    url: `https://example.com/${partial.id}`,
    description: null,
    language: 'en',
    category: 'uncategorized',
    categoryConfidence: 0,
    publishedAt: '2026-12-14T08:00:00.000Z',
    collectedAt: '2026-12-14T09:00:00.000Z',
    clusterId: null,
    clusterTitle: null,
    archivedAt: null,
    syllabusTopicId: null,
    aiSummary: null,
    aiKeyFacts: null,
    aiProvider: null,
    aiModel: null,
    aiGeneratedAt: null,
    ...partial,
  };
}

function source(partial: Partial<NewsSource> & { id: string }): NewsSource {
  return {
    name: 'Source',
    feedUrl: 'https://example.com/feed',
    siteUrl: null,
    language: 'en',
    region: 'international',
    sourceType: 'news',
    status: 'enabled',
    priority: 100,
    httpEtag: null,
    httpLastModified: null,
    lastCheckedAt: null,
    lastSuccessAt: null,
    lastStatus: null,
    lastError: null,
    lastDurationMs: null,
    lastEntriesSeen: null,
    notes: null,
    consecutiveFailures: 0,
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
    ...partial,
  } as NewsSource;
}

describe('source health', () => {
  it('is untested before the first check and inactive when not collected', () => {
    expect(sourceHealth(source({ id: S1 }), T)).toBe('untested');
    expect(sourceHealth(source({ id: S1, status: 'disabled', lastCheckedAt: new Date(T).toISOString() }), T)).toBe('inactive');
  });

  it('moves to degraded and then failing with failures in a row', () => {
    const base = {
      id: S1,
      lastCheckedAt: new Date(T).toISOString(),
      lastSuccessAt: new Date(T - HOUR).toISOString(),
    };
    expect(sourceHealth({ ...source(base), consecutiveFailures: 0 }, T)).toBe('healthy');
    expect(sourceHealth({ ...source(base), consecutiveFailures: 2 }, T)).toBe('degraded');
    expect(sourceHealth({ ...source(base), consecutiveFailures: 3 }, T)).toBe('failing');
  });

  it('calls a source degraded when its last success is old', () => {
    expect(
      sourceHealth(
        source({
          id: S1,
          lastCheckedAt: new Date(T).toISOString(),
          lastSuccessAt: new Date(T - 30 * HOUR).toISOString(),
        }),
        T,
      ),
    ).toBe('degraded');
  });

  it('treats a stream with no success or an old success as stale', () => {
    expect(streamIsStale(null, T)).toBe(true);
    expect(streamIsStale(new Date(T - 2 * HOUR).toISOString(), T)).toBe(false);
    expect(streamIsStale(new Date(T - 30 * HOUR).toISOString(), T)).toBe(true);
    expect(staleMessage(null, T)).toMatch(/No collection has run yet/);
    expect(staleMessage(new Date(T - 30 * HOUR).toISOString(), T)).toMatch(/30 hours ago/);
    expect(staleMessage(new Date(T - 3 * 24 * HOUR).toISOString(), T)).toMatch(/3 days ago/);
  });

  it('warns about a feed that answers with no entries', () => {
    expect(zeroEntriesWarning({ lastStatus: 'ok', lastEntriesSeen: 0 })).toMatch(/no entries/);
    expect(zeroEntriesWarning({ lastStatus: 'ok', lastEntriesSeen: 4 })).toBeNull();
    expect(zeroEntriesWarning({ lastStatus: 'failed', lastEntriesSeen: null })).toBeNull();
  });
});

describe('checking feeds without collecting', () => {
  it('writes the result, the timing and the entry count for one feed', async () => {
    const fake = createNewsFake({
      news_sources: [makeSource({ id: S1, name: 'One', status: 'enabled' })],
    });
    const client = asUser(fake, OWNER_ID);
    const listed = await listEnabledSources(client);
    const outcome = await checkSource(client, listed.data![0]!, {
      fetchXml: async () => ok(feedXml(2)),
      now: () => T,
    });

    expect(outcome.status).toBe('ok');
    expect(outcome.entriesSeen).toBe(2);
    expect(outcome.health).toBe('healthy');
    expect(fake.db.news_sources?.[0]?.last_entries_seen).toBe(2);
    expect(typeof fake.db.news_sources?.[0]?.last_duration_ms).toBe('number');
  });

  it('counts a failure and keeps the last success time', async () => {
    const successAt = new Date(T - 5 * HOUR).toISOString();
    const fake = createNewsFake({
      news_sources: [
        makeSource({ id: S1, status: 'enabled', lastSuccessAt: successAt, consecutiveFailures: 1 }),
      ],
    });
    const client = asUser(fake, OWNER_ID);
    const listed = await listEnabledSources(client);
    const outcome = await checkSource(client, listed.data![0]!, {
      fetchXml: async () => {
        throw new FeedFetchError('bad_status', 'The feed returned HTTP 500.', 500);
      },
      now: () => T,
    });

    expect(outcome.status).toBe('failed');
    expect(outcome.health).toBe('degraded');
    expect(fake.db.news_sources?.[0]?.consecutive_failures).toBe(2);
    expect(fake.db.news_sources?.[0]?.last_success_at).toBe(successAt);
  });

  it('checks every source and lets one failure pass the others', async () => {
    const fake = createNewsFake({
      news_sources: [
        makeSource({ id: S1, name: 'Good', status: 'enabled' }),
        makeSource({ id: S2, name: 'Bad', feedUrl: 'https://bad.example/feed', status: 'enabled' }),
        makeSource({ id: '33333333-3333-4333-8333-333333333333', name: 'Paused', status: 'disabled' }),
        makeSource({ id: '44444444-4444-4444-8444-444444444444', name: 'Old', status: 'archived' }),
      ],
    });
    const client = asUser(fake, OWNER_ID);
    const outcomes = await checkAllSources(client, {
      fetchXml: async (url: string) => {
        if (url.includes('bad.example')) throw new FeedFetchError('bad_status', 'HTTP 500', 500);
        return ok(feedXml(1));
      },
      now: () => T,
    });

    expect(outcomes.data).toHaveLength(3);
    expect(outcomes.data?.filter((entry) => entry.status === 'ok')).toHaveLength(2);
    expect(outcomes.data?.filter((entry) => entry.status === 'failed')).toHaveLength(1);
  });
});

describe('scheduled collection prerequisites', () => {
  it('is due when nothing ran, and not before the minimum interval', () => {
    expect(scheduledIsDue(null, T)).toBe(true);
    expect(scheduledIsDue(new Date(T - 60 * 60 * 1000).toISOString(), T)).toBe(true);
    expect(scheduledIsDue(new Date(T - 5 * 60 * 1000).toISOString(), T)).toBe(false);
  });

  it('skips a run when a recent run finished inside the interval', async () => {
    const fake = createNewsFake({
      news_sources: [makeSource({ id: S1, status: 'enabled' })],
      news_collection_runs: [
        {
          id: 'run-1',
          started_by: null,
          status: 'completed',
          sources_attempted: 1,
          sources_succeeded: 1,
          sources_failed: 0,
          articles_seen: 1,
          articles_inserted: 0,
          articles_duplicate: 1,
          articles_skipped: 0,
          error_message: null,
          started_at: new Date(T - 10 * 60 * 1000).toISOString(),
          finished_at: new Date(T - 5 * 60 * 1000).toISOString(),
        },
      ],
    });
    const result = await runScheduledCollection(asUser(fake, OWNER_ID), {
      fetchXml: async () => ok(feedXml(1)),
      now: () => T,
    });
    expect(result.data?.report).toBeNull();
    expect(result.data?.skippedReason).toMatch(/minimum interval/);
  });

  it('runs when due, with no signed-in person', async () => {
    const fake = createNewsFake({ news_sources: [makeSource({ id: S1, status: 'enabled' })] });
    const result = await runScheduledCollection(asUser(fake, OWNER_ID), {
      fetchXml: async () => ok(feedXml(1)),
      now: () => T,
    });
    expect(result.error).toBeNull();
    expect(result.data?.report?.articlesInserted).toBe(1);
    expect(fake.db.news_collection_runs?.[0]?.started_by).toBeNull();
  });

  it('refuses a worker token that is unset, short, or wrong', () => {
    expect(workerTokenIsValid('Bearer abcdefghijklmnop', undefined)).toBe(false);
    expect(workerTokenIsValid('Bearer abcdefghijklmnop', 'short')).toBe(false);
    expect(workerTokenIsValid(null, 'abcdefghijklmnop')).toBe(false);
    expect(workerTokenIsValid('Bearer zzzzzzzzzzzzzzzz', 'abcdefghijklmnop')).toBe(false);
    expect(workerTokenIsValid('Bearer abcdefghijklmnop', 'abcdefghijklmnop')).toBe(true);
  });
});

describe('study views', () => {
  it('groups one story from several publishers and keeps the newest first', () => {
    const group = groupArticlesByCluster([
      article({ id: 'a', clusterId: 'c1', sourceName: 'BBC World' }),
      article({ id: 'b', clusterId: 'c1', sourceName: 'NPR World' }),
      article({ id: 'c' }),
    ]);
    expect(group).toHaveLength(2);
    expect(group[0]?.articles.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(alsoCoveredBy(group[0]!)).toEqual(['NPR World']);
  });

  it('builds a digest that drops empty categories and caps the top list', () => {
    const digest = buildDigest({
      days: 7,
      categories: [
        { category: 'nepal_governance', count: 3 },
        { category: 'economy_development', count: 0 },
      ],
      topArticles: Array.from({ length: 9 }, (_, index) => article({ id: `a${index}` })),
      nowMs: T,
    });
    expect(digest.total).toBe(3);
    expect(digest.categories).toEqual([{ category: 'nepal_governance', count: 3 }]);
    expect(digest.topArticles).toHaveLength(5);
    expect(digest.from).toBe(new Date(T - 7 * 24 * HOUR).toISOString());
  });

  it('finds the last finished run for the stale banner', async () => {
    const fake = createNewsFake({
      news_collection_runs: [
        { id: 'r1', status: 'completed', finished_at: new Date(T - HOUR).toISOString(), started_at: new Date(T - HOUR).toISOString(), sources_attempted: 0, sources_succeeded: 0, sources_failed: 0, articles_seen: 0, articles_inserted: 0, articles_duplicate: 0, articles_skipped: 0, started_by: null, error_message: null },
        { id: 'r2', status: 'failed', finished_at: new Date(T - 10 * HOUR).toISOString(), started_at: new Date(T - 10 * HOUR).toISOString(), sources_attempted: 0, sources_succeeded: 0, sources_failed: 0, articles_seen: 0, articles_inserted: 0, articles_duplicate: 0, articles_skipped: 0, started_by: null, error_message: null },
      ],
    });
    const result = await latestSuccessfulRun(asUser(fake, OWNER_ID));
    expect(result.data?.id).toBe('r1');
  });
});
