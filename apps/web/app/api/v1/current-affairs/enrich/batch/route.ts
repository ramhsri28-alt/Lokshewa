import { enrichBatchSchema } from '@shared/schemas/current-affairs';
import { enrichArticles } from '@modules/current-affairs/enrich';
import { listUnenrichedArticles } from '@services/database/news-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/current-affairs/enrich/batch — owner only.
 * Picks the newest articles that have no AI summary and asks the existing
 * Stage 5 gateway for a short study note. The batch is small on purpose: AI
 * output costs money once a real provider is configured.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = enrichBatchSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the batch size.', 400, zodErrorDetails(parsed.error));
  }

  const candidates = await listUnenrichedArticles(auth.supabase, parsed.data.limit);
  if (candidates.error || !candidates.data) {
    const error = candidates.error ?? { code: 'server_error' as const, message: 'Articles could not be read.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  if (candidates.data.length === 0) {
    return noStore(jsonOk({ attempted: 0, enriched: 0, results: [] }));
  }

  const result = await enrichArticles(
    auth.supabase,
    auth.user.id,
    candidates.data.map((article) => article.id),
  );
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'AI enrichment failed.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }

  return noStore(
    jsonOk({
      attempted: result.data.length,
      enriched: result.data.filter((entry) => entry.enriched).length,
      results: result.data,
    }),
  );
}
