import { NEWS_LIMITS } from '@shared/constants/current-affairs';
import {
  consumeRefreshSlot,
  latestRunningRun,
  windowStartFor,
} from '@services/database/news-repository';
import { collectAllSources } from '@modules/current-affairs/collect';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';

/**
 * POST /api/v1/current-affairs/collect — owner-only manual refresh.
 *
 * Two guards run before any fetch: a shared fixed-window limit in the
 * database, and a check for a recent run that is still marked running. One
 * broken feed does not fail the whole run.
 */
export async function POST(): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const nowMs = Date.now();
  const since = new Date(nowMs - NEWS_LIMITS.runningRunMaxAgeMs).toISOString();
  const running = await latestRunningRun(auth.supabase, since);
  if (running.error) {
    return jsonError(running.error.code, running.error.message, statusForError(running.error.code));
  }
  if (running.data) {
    return jsonError(
      'conflict',
      'A collection is already running. Wait for it to finish, then try again.',
      409,
    );
  }

  const slot = await consumeRefreshSlot(
    auth.supabase,
    auth.user.id,
    windowStartFor(nowMs, NEWS_LIMITS.refreshWindowMs),
    NEWS_LIMITS.refreshPerWindow,
  );
  if (slot.error || !slot.data) {
    const error = slot.error ?? { code: 'server_error' as const, message: 'The refresh limit could not be checked.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  if (!slot.data.allowed) {
    return jsonError(
      'rate_limited',
      `Refresh is limited to ${NEWS_LIMITS.refreshPerWindow} times every ${NEWS_LIMITS.refreshWindowMs / 60000} minutes. Please wait.`,
      429,
    );
  }

  const report = await collectAllSources(auth.supabase, auth.user.id);
  if (report.error || !report.data) {
    const error = report.error ?? { code: 'server_error' as const, message: 'Collection could not be started.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(report.data));
}
