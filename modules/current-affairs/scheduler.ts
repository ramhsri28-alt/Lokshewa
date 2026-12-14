import type { SupabaseClient } from '@supabase/supabase-js';
import { NEWS_LIMITS, NEWS_WORKER } from '../../shared/constants/current-affairs';
import type { ApiResult } from '../../shared/types/api';
import type { CollectionReport } from '../../shared/types/current-affairs';
import {
  latestRunningRun,
  listRecentRuns,
} from '../../services/database/news-repository';
import { collectAllSources, type CollectDependencies } from './collect';

/**
 * Scheduled collection, prepared but not started.
 *
 * The app has no scheduler and no service credential yet, so nothing calls
 * runScheduledCollection on a timer. The function exists so a future worker
 * reuses the same pipeline instead of a copy, and so its two safety rules —
 * a minimum interval and a single run at a time — are testable now.
 *
 * A worker still needs: an authenticated identity that is allowed to write
 * (a recorded owner session or a dedicated service credential decision), a
 * token stored outside the repository, and a cost limit per day.
 */

export function scheduledIsDue(
  lastFinishedAt: string | null,
  nowMs: number,
  minIntervalMs: number = NEWS_WORKER.minIntervalMs,
): boolean {
  if (!lastFinishedAt) return true;
  const time = new Date(lastFinishedAt).getTime();
  if (!Number.isFinite(time)) return true;
  return nowMs - time >= minIntervalMs;
}

export interface ScheduledRunResult {
  report: CollectionReport | null;
  skippedReason: string | null;
}

export async function runScheduledCollection(
  supabase: SupabaseClient,
  deps: CollectDependencies = {},
): Promise<ApiResult<ScheduledRunResult>> {
  const now = deps.now ?? Date.now;
  const nowMs = now();

  const running = await latestRunningRun(
    supabase,
    new Date(nowMs - NEWS_LIMITS.runningRunMaxAgeMs).toISOString(),
  );
  if (running.error) return { data: null, error: running.error };
  if (running.data) {
    return { data: { report: null, skippedReason: 'A collection is already running.' }, error: null };
  }

  const recent = await listRecentRuns(supabase, 1);
  if (recent.error) return { data: null, error: recent.error };
  const lastFinishedAt = recent.data?.[0]?.finishedAt ?? null;
  if (!scheduledIsDue(lastFinishedAt, nowMs)) {
    return {
      data: {
        report: null,
        skippedReason: 'The last collection finished less than the minimum interval ago.',
      },
      error: null,
    };
  }

  // started_by stays null: a scheduled run has no signed-in person.
  const report = await collectAllSources(supabase, null, deps);
  if (report.error || !report.data) {
    return {
      data: null,
      error: report.error ?? { code: 'server_error', message: 'The scheduled collection failed.' },
    };
  }
  return { data: { report: report.data, skippedReason: null }, error: null };
}

/**
 * Compare a bearer header with the configured worker token.
 *
 * An unset token disables the path: no token, no scheduled collection. The
 * comparison is length-independent on purpose, so a wrong token does not leak
 * the correct length through timing.
 */
export function workerTokenIsValid(
  headerValue: string | null,
  expectedToken: string | undefined,
): boolean {
  if (!expectedToken || expectedToken.length < 16) return false;
  if (!headerValue) return false;
  const prefix = 'Bearer ';
  if (!headerValue.startsWith(prefix)) return false;
  const given = headerValue.slice(prefix.length);
  if (given.length !== expectedToken.length) return false;
  let mismatch = 0;
  for (let index = 0; index < given.length; index += 1) {
    mismatch |= given.charCodeAt(index) ^ expectedToken.charCodeAt(index);
  }
  return mismatch === 0;
}
