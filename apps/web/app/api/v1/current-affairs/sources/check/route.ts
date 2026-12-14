import { checkAllSources } from '@modules/current-affairs/health-check';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';

/**
 * POST /api/v1/current-affairs/sources/check — owner only.
 * Fetches and parses every non-archived feed without saving an article, then
 * reports each feed's health. Does not use the collection refresh limit,
 * because no article is written.
 */
export async function POST(): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const result = await checkAllSources(auth.supabase);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'The sources could not be checked.' };
    return jsonError(error.code, error.message, 500);
  }
  return noStore(jsonOk(result.data));
}
