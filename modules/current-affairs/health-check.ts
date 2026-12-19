import type { SupabaseClient } from '@supabase/supabase-js';
import { NEWS_HEALTH, NEWS_LIMITS } from '../../shared/constants/current-affairs';
import type { ApiResult } from '../../shared/types/api';
import type { NewsSource, NewsSourceHealth } from '../../shared/types/current-affairs';
import {
  listNewsSources,
  updateSourceFetchResult,
} from '../../services/database/news-repository';
import { fetchFeedXml, FeedFetchError } from './fetch-feed';
import { sourceHealth } from './health';
import { FeedParseError, parseFeed } from './parse-feed';

/**
 * "Check sources" — fetch and parse every feed without saving an article.
 *
 * This answers "is the feed still there?" for the whole list in one action. It
 * does not insert articles and it does not take a refresh slot, because the
 * manual collection action is the only thing that writes articles.
 */

export interface SourceCheckOutcome {
  sourceId: string;
  name: string;
  status: 'ok' | 'not_modified' | 'failed';
  httpStatus: number | null;
  entriesSeen: number;
  durationMs: number;
  error: string | null;
  health: NewsSourceHealth;
}

export interface SourceCheckDependencies {
  fetchXml?: typeof fetchFeedXml;
  now?: () => number;
}

function healthAfter(source: NewsSource, update: Partial<NewsSource>, nowMs: number): NewsSourceHealth {
  return sourceHealth({ ...source, ...update }, nowMs);
}

export async function checkSource(
  supabase: SupabaseClient,
  source: NewsSource,
  deps: SourceCheckDependencies = {},
): Promise<SourceCheckOutcome> {
  const fetchXml = deps.fetchXml ?? fetchFeedXml;
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const checkedAt = new Date(startedAt).toISOString();

  try {
    // No ETag here on purpose: a health check must fetch a real answer.
    const fetched = await fetchXml(source.feedUrl);
    const entries = fetched.xml ? parseFeed(fetched.xml) : [];
    const durationMs = now() - startedAt;

    await updateSourceFetchResult(supabase, {
      sourceId: source.id,
      httpEtag: fetched.etag,
      httpLastModified: fetched.lastModified,
      lastCheckedAt: checkedAt,
      lastSuccessAt: checkedAt,
      lastStatus: 'ok',
      lastError: null,
      consecutiveFailures: 0,
      lastDurationMs: durationMs,
      lastEntriesSeen: entries.length,
    }).catch(() => undefined);

    return {
      sourceId: source.id,
      name: source.name,
      status: 'ok',
      httpStatus: fetched.httpStatus,
      entriesSeen: entries.length,
      durationMs,
      error: null,
      health: healthAfter(source, {
        lastCheckedAt: checkedAt,
        lastSuccessAt: checkedAt,
        lastStatus: 'ok',
        consecutiveFailures: 0,
      }, now()),
    };
  } catch (error) {
    const durationMs = now() - startedAt;
    const isHttp = error instanceof FeedFetchError || error instanceof FeedParseError;
    const message = isHttp ? error.message.slice(0, 500) : 'The feed could not be checked.';
    const failures = source.consecutiveFailures + 1;

    await updateSourceFetchResult(supabase, {
      sourceId: source.id,
      httpEtag: source.httpEtag,
      httpLastModified: source.httpLastModified,
      lastCheckedAt: checkedAt,
      lastSuccessAt: source.lastSuccessAt,
      lastStatus: 'failed',
      lastError: message,
      consecutiveFailures: failures,
      lastDurationMs: durationMs,
      lastEntriesSeen: null,
    }).catch(() => undefined);

    return {
      sourceId: source.id,
      name: source.name,
      status: 'failed',
      httpStatus: error instanceof FeedFetchError ? error.httpStatus : null,
      entriesSeen: 0,
      durationMs,
      error: message,
      health: healthAfter(source, {
        lastCheckedAt: checkedAt,
        lastStatus: 'failed',
        consecutiveFailures: failures,
      }, now()),
    };
  }
}

/** Check every non-archived source, a few at a time. One failure never stops the rest. */
export async function checkAllSources(
  supabase: SupabaseClient,
  deps: SourceCheckDependencies = {},
): Promise<ApiResult<SourceCheckOutcome[]>> {
  const sourcesResult = await listNewsSources(supabase, { includeArchived: false });
  if (sourcesResult.error || !sourcesResult.data) {
    return {
      data: null,
      error: sourcesResult.error ?? { code: 'server_error', message: 'Sources could not be read.' },
    };
  }

  const outcomes: SourceCheckOutcome[] = [];
  const sources = sourcesResult.data;
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < sources.length) {
      const index = cursor;
      cursor += 1;
      const source = sources[index];
      if (!source) continue;
      outcomes[index] = await checkSource(supabase, source, deps);
    }
  }

  const runners = Array.from(
    { length: Math.max(1, Math.min(NEWS_HEALTH.checkConcurrency, sources.length)) },
    () => worker(),
  );
  await Promise.all(runners);

  return { data: outcomes.filter(Boolean), error: null };
}

export const CHECK_LIMITS = {
  timeoutMs: NEWS_LIMITS.fetchTimeoutMs,
} as const;
