import { updateNewsSourceSchema } from '@shared/schemas/current-affairs';
import { updateSource } from '@modules/current-affairs/source-service';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** PATCH /api/v1/current-affairs/sources/[sourceId] — owner only. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ sourceId: string }> },
): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const { sourceId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateNewsSourceSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the source details.', 400, zodErrorDetails(parsed.error));
  }

  const result = await updateSource(auth.supabase, sourceId, parsed.data);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'The source could not be saved.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}

/** DELETE archives the source; rows and collected articles are kept. */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ sourceId: string }> },
): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const { sourceId } = await context.params;
  const result = await updateSource(auth.supabase, sourceId, { status: 'archived' });
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'The source could not be archived.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}
