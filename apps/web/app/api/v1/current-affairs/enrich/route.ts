import { enrichArticleSchema } from '@shared/schemas/current-affairs';
import { enrichArticles } from '@modules/current-affairs/enrich';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/current-affairs/enrich — optional AI summaries.
 * Any signed-in user may ask for a summary of shared articles. With no AI
 * provider configured this returns an honest "AI is not configured" result
 * and stores nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = enrichArticleSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const result = await enrichArticles(auth.supabase, auth.user.id, parsed.data.articleIds);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'AI enrichment failed.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}
