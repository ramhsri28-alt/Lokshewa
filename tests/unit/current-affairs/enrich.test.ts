import { describe, expect, it } from 'vitest';
import { enrichArticle } from '@modules/current-affairs/enrich';
import { createAiRouter } from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import { createMemoryRateLimitStore } from '@services/ai/rate-limit';
import type { AiProvider } from '@services/ai/provider';
import type { AiGeneratedText } from '@shared/types/ai';
import { getNewsArticle } from '@services/database/news-repository';
import { asUser, createNewsFake, makeArticle, makeSource, OWNER_ID, OTHER_USER_ID } from './fake-news-supabase';

const S1 = '11111111-1111-4111-8111-111111111111';

function seeded() {
  return createNewsFake({
    news_sources: [makeSource({ id: S1, name: 'Shared Source', feedUrl: 'https://shared.example/feed' })],
    news_articles: [
      makeArticle({ id: 'a-1', source_id: S1, title: 'Nepal parliament passes budget bill', description: 'Lawmakers passed the bill after debate.' }),
    ],
  });
}

function fixedProvider(text: string): AiProvider {
  return {
    id: 'fixed',
    label: 'fixed test provider',
    isMock: false,
    isConfigured: () => true,
    async generate() {
      const data: AiGeneratedText = {
        text,
        provider: 'fixed',
        model: 'test-1',
        usage: { promptTokens: 1, completionTokens: 1 },
        finishReason: 'stop',
        isMock: false,
      };
      return { data, error: null };
    },
  };
}

function routerWith(provider: AiProvider) {
  const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true, retries: 0 };
  return createAiRouter(config, { providers: [provider], rateLimitStore: createMemoryRateLimitStore() });
}

describe('AI enrichment is optional', () => {
  it('works with no provider configured and stores nothing', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OWNER_ID);
    const result = await enrichArticle(supabase, OWNER_ID, 'a-1');
    expect(result.data?.enriched).toBe(false);
    expect(result.data?.skippedReason).toContain('not configured');
    const article = await getNewsArticle(supabase, 'a-1');
    expect(article.data?.aiSummary).toBeNull();
    expect(article.data?.title).toBe('Nepal parliament passes budget bill');
  });

  it('stores a labelled summary separate from the publisher text', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OWNER_ID);
    const router = routerWith(
      fixedProvider('Parliament passed the budget after a long debate.\n- The bill was passed today\n- Debate lasted several hours'),
    );
    const result = await enrichArticle(supabase, OWNER_ID, 'a-1', router);
    expect(result.data?.enriched).toBe(true);
    const article = await getNewsArticle(supabase, 'a-1');
    expect(article.data?.aiSummary).toContain('Parliament passed');
    expect(article.data?.aiKeyFacts).toHaveLength(2);
    expect(article.data?.aiProvider).toBe('fixed');
    // Original publisher text is untouched.
    expect(article.data?.title).toBe('Nepal parliament passes budget bill');
    expect(article.data?.description).toBe('Lawmakers passed the bill after debate.');
  });

  it('does not enrich the same article twice', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OWNER_ID);
    const router = routerWith(fixedProvider('A short summary here.\n- One fact'));
    await enrichArticle(supabase, OWNER_ID, 'a-1', router);
    const again = await enrichArticle(supabase, OWNER_ID, 'a-1', router);
    expect(again.data?.enriched).toBe(false);
    expect(again.data?.summary).toBeTruthy();
  });

  it('lets another signed-in user request enrichment of the shared article', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OTHER_USER_ID);
    const router = routerWith(fixedProvider('A short summary here.\n- One fact'));
    const result = await enrichArticle(supabase, OTHER_USER_ID, 'a-1', router);
    expect(result.data?.enriched).toBe(true);
  });

  it('keeps the article readable when the provider fails', async () => {
    const fake = seeded();
    const supabase = asUser(fake, OWNER_ID);
    const failing: AiProvider = {
      id: 'fixed',
      label: 'fixed test provider',
      isMock: false,
      isConfigured: () => true,
      async generate() {
        return { data: null, error: { code: 'provider_unavailable', message: 'down' } };
      },
    };
    const result = await enrichArticle(supabase, OWNER_ID, 'a-1', routerWith(failing));
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('provider_unavailable');
    const article = await getNewsArticle(supabase, 'a-1');
    expect(article.data?.title).toBeTruthy();
    expect(article.data?.aiSummary).toBeNull();
  });
});
