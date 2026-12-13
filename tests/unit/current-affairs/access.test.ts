import { describe, expect, it } from 'vitest';
import { consumeRefreshSlot, isAppOwner, listNewsArticles, listNewsSources, latestRunningRun, windowStartFor } from '@services/database/news-repository';
import { asUser, createNewsFake, makeArticle, makeSource, OWNER_ID, OTHER_USER_ID } from './fake-news-supabase';
import { NEWS_LIMITS } from '@shared/constants/current-affairs';

const S1 = '11111111-1111-4111-8111-111111111111';

function seeded() {
  return createNewsFake({
    news_sources: [makeSource({ id: S1, name: 'Shared Source', feedUrl: 'https://shared.example/feed' })],
    news_articles: [
      makeArticle({ id: 'a-1', source_id: S1, title: 'Nepal parliament budget debate continues', category: 'nepal_governance', language: 'en' }),
      makeArticle({ id: 'a-2', source_id: S1, title: 'Flood relief reaches remote villages', category: 'environment_disasters', language: 'en', url: 'https://shared.example/flood', canonical_url: 'https://shared.example/flood' }),
    ],
  });
}

describe('shared reading', () => {
  it('lets any signed-in user read the shared stream', async () => {
    const fake = seeded();
    const reader = asUser(fake, OTHER_USER_ID);
    const articles = await listNewsArticles(reader, { limit: 10 });
    expect(articles.data?.articles).toHaveLength(2);
    expect(articles.data?.articles[0]?.sourceName).toBe('Shared Source');
    const sources = await listNewsSources(reader);
    expect(sources.data).toHaveLength(1);
  });

  it('filters by category, language, source, search and date', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OWNER_ID);

    const byCategory = await listNewsArticles(supabase, { category: 'environment_disasters' });
    expect(byCategory.data?.articles.map((a) => a.id)).toEqual(['a-2']);

    const bySearch = await listNewsArticles(supabase, { query: 'parliament' });
    expect(bySearch.data?.articles.map((a) => a.id)).toEqual(['a-1']);

    const bySource = await listNewsArticles(supabase, { sourceId: S1 });
    expect(bySource.data?.total).toBe(2);

    const byDate = await listNewsArticles(supabase, { fromDate: '2026-12-13', toDate: '2026-12-13' });
    expect(byDate.data?.total).toBe(2);

    const page = await listNewsArticles(supabase, { limit: 1, offset: 1 });
    expect(page.data?.articles).toHaveLength(1);
    expect(page.data?.total).toBe(2);
  });
});

describe('owner rule', () => {
  it('is true only for the first account', async () => {
    const fake = seeded();
    expect((await isAppOwner(asUser(fake, OWNER_ID))).data).toBe(true);
    expect((await isAppOwner(asUser(fake, OTHER_USER_ID))).data).toBe(false);
  });
});

describe('refresh limit and running guard', () => {
  it('allows the configured number of refreshes per window, then refuses', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OWNER_ID);
    const window = windowStartFor(Date.now(), NEWS_LIMITS.refreshWindowMs);
    for (let i = 1; i <= NEWS_LIMITS.refreshPerWindow; i += 1) {
      const slot = await consumeRefreshSlot(supabase, OWNER_ID, window, NEWS_LIMITS.refreshPerWindow);
      expect(slot.data?.allowed, `hit ${i}`).toBe(true);
      expect(slot.data?.hits).toBe(i);
    }
    const blocked = await consumeRefreshSlot(supabase, OWNER_ID, window, NEWS_LIMITS.refreshPerWindow);
    expect(blocked.data?.allowed).toBe(false);
  });

  it('keeps counters separate per user', async () => {
    const fake = seeded();
    const window = windowStartFor(Date.now(), NEWS_LIMITS.refreshWindowMs);
    const a = await consumeRefreshSlot(asUser(fake, OWNER_ID), OWNER_ID, window, 1);
    const b = await consumeRefreshSlot(asUser(fake, OTHER_USER_ID), OTHER_USER_ID, window, 1);
    expect(a.data?.allowed).toBe(true);
    expect(b.data?.allowed).toBe(true);
    expect(b.data?.hits).toBe(1);
  });

  it('finds a recent running run and ignores an old one', async () => {
    const fake = createNewsFake({
      news_collection_runs: [
        {
          id: 'run-old', started_by: OWNER_ID, status: 'running',
          sources_attempted: 0, sources_succeeded: 0, sources_failed: 0,
          articles_seen: 0, articles_inserted: 0, articles_duplicate: 0, articles_skipped: 0,
          error_message: null, started_at: '2020-01-01T00:00:00.000Z', finished_at: null,
          created_at: '2020-01-01T00:00:00.000Z',
        },
        {
          id: 'run-new', started_by: OWNER_ID, status: 'running',
          sources_attempted: 0, sources_succeeded: 0, sources_failed: 0,
          articles_seen: 0, articles_inserted: 0, articles_duplicate: 0, articles_skipped: 0,
          error_message: null, started_at: new Date().toISOString(), finished_at: null,
          created_at: new Date().toISOString(),
        },
      ],
    });
    const supabase = asUser(fake, OWNER_ID);
    const since = new Date(Date.now() - NEWS_LIMITS.runningRunMaxAgeMs).toISOString();
    const running = await latestRunningRun(supabase, since);
    expect(running.data?.id).toBe('run-new');
  });
});
