import type { SupabaseClient } from '@supabase/supabase-js';
import { NEWS_LIMITS } from '../../shared/constants/current-affairs';
import type { ApiResult } from '../../shared/types/api';
import type {
  CollectionReport,
  NewsCategory,
  NewsSource,
  SourceFetchOutcome,
} from '../../shared/types/current-affairs';
import {
  assignArticleClusters,
  finishCollectionRun,
  insertNewsArticles,
  listEnabledSources,
  listRecentArticlesForClustering,
  startCollectionRun,
  updateSourceFetchResult,
  type NewArticleValues,
} from '../../services/database/news-repository';
import { classifyArticle, guessLanguage } from './classify';
import { clusterArticles } from './cluster';
import { fetchFeedXml, FeedFetchError } from './fetch-feed';
import { FeedParseError, parseFeed } from './parse-feed';
import { canonicalizeUrl } from './url-security';

/**
 * The collection pipeline. It is a plain function over the database client,
 * so the same code can be called by the manual refresh button today and by
 * a future scheduled worker later. Nothing here runs on a timer.
 *
 * One broken feed never stops the others, and a failed feed never deletes
 * articles collected earlier. Source health is written back after every
 * attempt, including a conditional request that returns "not modified".
 */

export interface CollectDependencies {
  fetchXml?: typeof fetchFeedXml;
  now?: () => number;
  makeId?: () => string;
}

const ERROR_TEXT: Record<string, string> = {
  unsafe_url: 'unsafe_url',
  timeout: 'timeout',
  too_large: 'too_large',
  bad_status: 'bad_status',
  bad_content_type: 'bad_content_type',
  too_many_redirects: 'too_many_redirects',
  network: 'network',
  malformed: 'malformed_feed',
  not_a_feed: 'not_a_feed',
  empty: 'empty_feed',
};

function errorCode(error: unknown): string {
  if (error instanceof FeedFetchError) return ERROR_TEXT[error.kind] ?? 'network';
  if (error instanceof FeedParseError) return ERROR_TEXT[error.kind] ?? 'malformed_feed';
  return 'network';
}

function safeMessage(error: unknown): string {
  if (error instanceof FeedFetchError || error instanceof FeedParseError) {
    return error.message.slice(0, 500);
  }
  return 'The feed could not be collected.';
}

export async function collectFromSource(
  supabase: SupabaseClient,
  source: NewsSource,
  deps: CollectDependencies = {},
): Promise<SourceFetchOutcome> {
  const fetchXml = deps.fetchXml ?? fetchFeedXml;
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const checkedAt = new Date(startedAt).toISOString();
  let entriesSeen = 0;
  let inserted = 0;
  let duplicates = 0;
  let skipped = 0;

  try {
    const fetched = await fetchXml(source.feedUrl, {
      etag: source.httpEtag,
      lastModified: source.httpLastModified,
    });

    if (fetched.status === 'not_modified') {
      await updateSourceFetchResult(supabase, {
        sourceId: source.id,
        httpEtag: fetched.etag,
        httpLastModified: fetched.lastModified,
        lastCheckedAt: checkedAt,
        lastSuccessAt: checkedAt,
        lastStatus: 'not_modified',
        lastError: null,
        consecutiveFailures: 0,
        lastDurationMs: now() - startedAt,
        lastEntriesSeen: 0,
      });
      return {
        sourceId: source.id,
        status: 'not_modified',
        httpStatus: fetched.httpStatus,
        entriesSeen: 0,
        inserted: 0,
        duplicates: 0,
        skipped: 0,
        error: null,
        durationMs: now() - startedAt,
      };
    }

    const entries = parseFeed(fetched.xml ?? '');
    entriesSeen = entries.length;

    const values: NewArticleValues[] = [];
    const seenCanonical = new Set<string>();
    const seenGuid = new Set<string>();
    for (const entry of entries) {
      const canonical = canonicalizeUrl(entry.url);
      if (!canonical) {
        skipped += 1;
        continue;
      }
      const guidKey = entry.guid ? `${source.id}:${entry.guid}` : null;
      if (seenCanonical.has(canonical) || (guidKey && seenGuid.has(guidKey))) {
        duplicates += 1;
        continue;
      }
      seenCanonical.add(canonical);
      if (guidKey) seenGuid.add(guidKey);

      const language = entry.language === 'ne' || entry.language === 'en'
        ? entry.language
        : guessLanguage(`${entry.title} ${entry.description ?? ''}`);
      const classified = classifyArticle({
        title: entry.title,
        description: entry.description,
        sourceType: source.sourceType,
        region: source.region,
      });
      values.push({
        sourceId: source.id,
        title: entry.title,
        url: entry.url,
        canonicalUrl: canonical,
        guid: entry.guid,
        description: entry.description,
        language,
        category: classified.category,
        categoryConfidence: classified.confidence,
        publishedAt: entry.publishedAt,
      });
    }

    const stored = await insertNewsArticles(supabase, values);
    if (stored.error || !stored.data) {
      throw new Error(stored.error?.message ?? 'The articles could not be saved.');
    }
    inserted = stored.data.inserted.length;
    duplicates += stored.data.duplicates;

    await updateSourceFetchResult(supabase, {
      sourceId: source.id,
      httpEtag: fetched.etag,
      httpLastModified: fetched.lastModified,
      lastCheckedAt: checkedAt,
      lastSuccessAt: checkedAt,
      lastStatus: 'ok',
      lastError: null,
      consecutiveFailures: 0,
      lastDurationMs: now() - startedAt,
      lastEntriesSeen: entriesSeen,
    });

    return {
      sourceId: source.id,
      status: 'ok',
      httpStatus: fetched.httpStatus,
      entriesSeen,
      inserted,
      duplicates,
      skipped,
      error: null,
      durationMs: now() - startedAt,
    };
  } catch (error) {
    const code = errorCode(error);
    await updateSourceFetchResult(supabase, {
      sourceId: source.id,
      httpEtag: source.httpEtag,
      httpLastModified: source.httpLastModified,
      lastCheckedAt: checkedAt,
      lastSuccessAt: source.lastSuccessAt,
      lastStatus: 'failed',
      lastError: `${code}: ${safeMessage(error)}`.slice(0, 500),
      consecutiveFailures: source.consecutiveFailures + 1,
      lastDurationMs: now() - startedAt,
      lastEntriesSeen: null,
    }).catch(() => undefined);
    return {
      sourceId: source.id,
      status: 'failed',
      httpStatus: error instanceof FeedFetchError ? error.httpStatus : null,
      entriesSeen,
      inserted: 0,
      duplicates: 0,
      skipped,
      error: `${code}: ${safeMessage(error)}`.slice(0, 500),
      durationMs: now() - startedAt,
    };
  }
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function next(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      if (item !== undefined) results[index] = await worker(item, index);
    }
  }
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, next);
  await Promise.all(runners);
  return results;
}

/** Group freshly inserted articles with very recent similar stories. */
export async function clusterNewArticles(
  supabase: SupabaseClient,
  insertedArticles: Array<{
    id: string;
    title: string;
    language: 'ne' | 'en';
    publishedAt: string | null;
    url: string;
    category: NewsCategory;
  }>,
  makeId: () => string,
): Promise<number> {
  if (insertedArticles.length === 0) return 0;
  const since = new Date(Date.now() - NEWS_LIMITS.clusterWindowHours * 3 * 60 * 60 * 1000).toISOString();
  const recent = await listRecentArticlesForClustering(supabase, since, 160);
  const recentRows = recent.data ?? [];
  const freshIds = new Set(insertedArticles.map((article) => article.id));
  const candidates = recentRows
    .filter((row) => !freshIds.has(row.id))
    .map((row) => ({
      id: row.id,
      title: row.title,
      language: row.language,
      publishedAt: row.publishedAt,
      canonicalUrl: row.canonicalUrl,
    }));

  const fresh = insertedArticles.map((article) => ({
    id: article.id,
    title: article.title,
    language: article.language,
    publishedAt: article.publishedAt,
    canonicalUrl: canonicalizeUrl(article.url) ?? article.url,
  }));
  const assignments = clusterArticles(fresh, candidates, makeId);
  if (assignments.length === 0) return 0;
  const stored = await assignArticleClusters(supabase, assignments);
  if (stored.error) return 0;
  return assignments.length;
}

/**
 * Collect from every enabled source. Writes one run row, so the dashboard
 * can show what the last manual refresh did. The caller is responsible for
 * the owner check and the refresh limit before calling this.
 */
export async function collectAllSources(
  supabase: SupabaseClient,
  startedBy: string | null,
  deps: CollectDependencies = {},
): Promise<ApiResult<CollectionReport>> {
  const makeId = deps.makeId ?? (() => globalThis.crypto.randomUUID());
  const now = deps.now ?? Date.now;

  const run = await startCollectionRun(supabase, startedBy);
  if (run.error || !run.data) {
    return {
      data: null,
      error: run.error ?? { code: 'server_error', message: 'The collection run could not be started.' },
    };
  }
  const runId = run.data.id;

  const sourcesResult = await listEnabledSources(supabase);
  if (sourcesResult.error || !sourcesResult.data) {
    await finishCollectionRun(supabase, runId, {
      status: 'failed',
      sourcesAttempted: 0,
      sourcesSucceeded: 0,
      sourcesFailed: 0,
      articlesSeen: 0,
      articlesInserted: 0,
      articlesDuplicate: 0,
      articlesSkipped: 0,
      errorMessage: sourcesResult.error?.message ?? 'Enabled sources could not be read.',
      finishedAt: new Date(now()).toISOString(),
    }).catch(() => undefined);
    return {
      data: null,
      error: sourcesResult.error ?? { code: 'server_error', message: 'Enabled sources could not be read.' },
    };
  }

  const sources = sourcesResult.data;
  const outcomes = await mapWithConcurrency(sources, NEWS_LIMITS.concurrency, (source) =>
    collectFromSource(supabase, source, deps),
  );

  const sourcesSucceeded = outcomes.filter((o) => o.status !== 'failed').length;
  const sourcesFailed = outcomes.length - sourcesSucceeded;
  const report: CollectionReport = {
    runId,
    status:
      outcomes.length === 0
        ? 'failed'
        : sourcesFailed === 0
          ? 'completed'
          : sourcesSucceeded === 0
            ? 'failed'
            : 'partial',
    sourcesAttempted: outcomes.length,
    sourcesSucceeded,
    sourcesFailed,
    articlesSeen: outcomes.reduce((sum, o) => sum + o.entriesSeen, 0),
    articlesInserted: outcomes.reduce((sum, o) => sum + o.inserted, 0),
    articlesDuplicate: outcomes.reduce((sum, o) => sum + o.duplicates, 0),
    articlesSkipped: outcomes.reduce((sum, o) => sum + o.skipped, 0),
    outcomes,
  };

  await finishCollectionRun(supabase, runId, {
    status: report.status,
    sourcesAttempted: report.sourcesAttempted,
    sourcesSucceeded: report.sourcesSucceeded,
    sourcesFailed: report.sourcesFailed,
    articlesSeen: report.articlesSeen,
    articlesInserted: report.articlesInserted,
    articlesDuplicate: report.articlesDuplicate,
    articlesSkipped: report.articlesSkipped,
    errorMessage: null,
    finishedAt: new Date(now()).toISOString(),
  }).catch(() => undefined);

  return { data: report, error: null };
}
