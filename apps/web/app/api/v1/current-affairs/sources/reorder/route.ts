import { reorderNewsSourcesSchema } from '@shared/schemas/current-affairs';
import { reorderSources } from '@modules/current-affairs/source-service';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** POST /api/v1/current-affairs/sources/reorder — owner only. */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = reorderNewsSourcesSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the source order.', 400, zodErrorDetails(parsed.error));
  }

  const result = await reorderSources(auth.supabase, parsed.data.ids);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'The order could not be saved.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}
