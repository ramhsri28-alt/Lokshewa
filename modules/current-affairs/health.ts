import { NEWS_HEALTH } from '../../shared/constants/current-affairs';
import type { NewsSource, NewsSourceHealth } from '../../shared/types/current-affairs';

/**
 * Source health and stream freshness.
 *
 * Health is derived, never stored: the stored facts are the last result, the
 * last success time and the count of failures in a row. This keeps one owner
 * action from writing a stale "healthy" label into the database.
 */

export type HealthInput = Pick<
  NewsSource,
  'status' | 'consecutiveFailures' | 'lastCheckedAt' | 'lastSuccessAt' | 'lastStatus'
>;

export function sourceHealth(source: HealthInput, nowMs: number = Date.now()): NewsSourceHealth {
  if (source.status !== 'enabled') return 'inactive';
  if (!source.lastCheckedAt) return 'untested';
  if (source.consecutiveFailures >= NEWS_HEALTH.failingAt) return 'failing';
  if (source.consecutiveFailures >= NEWS_HEALTH.degradedAt) return 'degraded';
  if (!source.lastSuccessAt) return 'failing';
  if (nowMs - new Date(source.lastSuccessAt).getTime() > NEWS_HEALTH.staleAfterMs) return 'degraded';
  return 'healthy';
}

export const HEALTH_LABELS: Record<NewsSourceHealth, string> = {
  healthy: 'Healthy',
  degraded: 'Degraded',
  failing: 'Failing',
  untested: 'Not tested yet',
  inactive: 'Not collected',
};

/** True when the whole stream is older than the stale limit, or never ran. */
export function streamIsStale(lastSuccessAt: string | null, nowMs: number = Date.now()): boolean {
  if (!lastSuccessAt) return true;
  const time = new Date(lastSuccessAt).getTime();
  if (!Number.isFinite(time)) return true;
  return nowMs - time > NEWS_HEALTH.staleAfterMs;
}

export function staleMessage(lastSuccessAt: string | null, nowMs: number): string {
  if (!lastSuccessAt) {
    return 'No collection has run yet. The list is empty until the owner refreshes collection.';
  }
  const hours = Math.floor((nowMs - new Date(lastSuccessAt).getTime()) / (60 * 60 * 1000));
  if (hours < 1) return 'The last collection was less than an hour ago.';
  if (hours < 48) return `The last collection was ${hours} hours ago.`;
  const days = Math.floor(hours / 24);
  return `The last collection was ${days} ${days === 1 ? 'day' : 'days'} ago.`;
}

/** A feed that answers but returns nothing is worth a look, not an error. */
export function zeroEntriesWarning(source: Pick<NewsSource, 'lastEntriesSeen' | 'lastStatus'>): string | null {
  if (source.lastStatus !== 'ok') return null;
  if (source.lastEntriesSeen === null) return null;
  if (source.lastEntriesSeen > 0) return null;
  return 'This feed answered but returned no entries. Its address may have changed.';
}
