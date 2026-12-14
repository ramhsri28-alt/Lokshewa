import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type { NewsArticle } from '../../shared/types/current-affairs';
import { getNewsArticle, updateArticleAiSummary } from '../../services/database/news-repository';
import { createOwnerAwareAiRouter } from '../ai-settings/resolve';
import type { AiRouter } from '../../services/ai/router';
import { stripToText } from './url-security';

/**
 * Optional AI enrichment. It is never required: with no provider configured
 * the article still shows its headline and publisher description, and this
 * function reports honestly that AI is off.
 *
 * The model is given only the headline and the publisher's own description,
 * clearly marked as untrusted text. Its answer is stored in separate
 * columns, labelled with the provider and model, and shown under an
 * "AI summary" heading. It never replaces the original text.
 */

export interface EnrichResult {
  articleId: string;
  enriched: boolean;
  skippedReason: string | null;
  summary: string | null;
}

function parseFacts(text: string): { summary: string; facts: string[] } {
  const lines = text
    .split(/\n+/)
    .map((line) => stripToText(line))
    .filter(Boolean);
  const facts: string[] = [];
  const summaryParts: string[] = [];
  for (const line of lines) {
    if (/^[-*•]\s*/.test(line)) {
      const fact = stripToText(line.replace(/^[-*•]\s*/, ''));
      if (fact) facts.push(fact.slice(0, 300));
    } else if (summaryParts.join(' ').length < 900) {
      summaryParts.push(stripToText(line));
    }
  }
  if (summaryParts.length === 0 && lines.length > 0) {
    summaryParts.push(stripToText(lines[0] ?? ''));
  }
  return {
    summary: summaryParts.join(' ').slice(0, 1200),
    facts: facts.slice(0, 6),
  };
}

export async function enrichArticle(
  supabase: SupabaseClient,
  userId: string,
  articleId: string,
  router?: AiRouter,
): Promise<ApiResult<EnrichResult>> {
  const activeRouter =
    router ?? (await createOwnerAwareAiRouter({ supabase, userId }));

  const onlyMock = activeRouter.providers.length > 0 && activeRouter.providers.every((p) => p.isMock);
  if (!activeRouter.config.enabled || activeRouter.providers.length === 0 || onlyMock) {
    return {
      data: { articleId, enriched: false, skippedReason: 'AI is not configured.', summary: null },
      error: null,
    };
  }

  const existing = await getNewsArticle(supabase, articleId);
  if (existing.error || !existing.data) {
    return {
      data: null,
      error: existing.error ?? { code: 'not_found', message: 'That article was not found.' },
    };
  }
  const article: NewsArticle = existing.data;
  if (article.aiSummary) {
    return {
      data: { articleId, enriched: false, skippedReason: 'This article already has an AI summary.', summary: article.aiSummary },
      error: null,
    };
  }

  const prompt = [
    'Write a short study note from the news item below. Reply with one short paragraph (at most 600 characters), then up to five short bullet lines starting with "- ", one key fact each.',
    'Use only facts stated in the item. Do not add dates, places or people that are not stated.',
    'Do not claim this is official syllabus material.',
    '',
    '<<<UNTRUSTED_NEWS_ITEM>>>',
    `Headline: ${article.title.slice(0, 500)}`,
    `Publisher description: ${(article.description ?? '').slice(0, 1500)}`,
    `<<<END_UNTRUSTED_NEWS_ITEM>>>`,
  ].join('\n');

  const generated = await activeRouter.generate({
    userId,
    messages: [{ role: 'user', content: prompt }],
    maxOutputTokens: 500,
  });
  if (generated.error || !generated.data) {
    return {
      data: null,
      error: generated.error ?? { code: 'server_error', message: 'The AI summary could not be made.' },
    };
  }

  const { summary, facts } = parseFacts(generated.data.text);
  if (!summary) {
    return {
      data: { articleId, enriched: false, skippedReason: 'The AI answer was empty.', summary: null },
      error: null,
    };
  }

  const isMock = generated.data.isMock;
  const finalSummary = isMock
    ? `[Test provider - not real AI output] ${summary}`
    : summary;
  const saved = await updateArticleAiSummary(supabase, {
    articleId,
    summary: finalSummary.slice(0, 2000),
    keyFacts: facts,
    provider: generated.data.provider,
    model: generated.data.model,
    generatedAt: new Date().toISOString(),
  });
  if (saved.error) return { data: null, error: saved.error };

  return {
    data: { articleId, enriched: true, skippedReason: null, summary: finalSummary },
    error: null,
  };
}

/** Enrich a small batch, newest first. One failure never stops the rest. */
export async function enrichArticles(
  supabase: SupabaseClient,
  userId: string,
  articleIds: string[],
  router?: AiRouter,
): Promise<ApiResult<EnrichResult[]>> {
  const results: EnrichResult[] = [];
  for (const articleId of articleIds.slice(0, 12)) {
    const one = await enrichArticle(supabase, userId, articleId, router);
    if (one.data) results.push(one.data);
    else results.push({ articleId, enriched: false, skippedReason: one.error?.message ?? 'Failed.', summary: null });
  }
  return { data: results, error: null };
}
