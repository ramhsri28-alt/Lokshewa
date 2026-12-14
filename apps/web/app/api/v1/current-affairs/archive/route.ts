import { archiveArticlesSchema } from '@shared/schemas/current-affairs';
import { archiveNewsArticlesBefore } from '@services/database/news-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/current-affairs/archive — owner only retention action.
 * Marks articles older than the given number of days as archived. Rows keep
 * their headline, link and dates; they only leave the default list.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = archiveArticlesSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the retention days.', 400, zodErrorDetails(parsed.error));
  }

  const nowMs = Date.now();
  const before = new Date(nowMs - parsed.data.olderThanDays * 24 * 60 * 60 * 1000).toISOString();
  const result = await archiveNewsArticlesBefore(auth.supabase, before, new Date(nowMs).toISOString());
  if (result.error || result.data === null) {
    const error = result.error ?? { code: 'server_error' as const, message: 'Articles could not be archived.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk({ archived: result.data, olderThanDays: parsed.data.olderThanDays, before }));
}
