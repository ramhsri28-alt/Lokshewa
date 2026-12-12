import { correctPage } from '@modules/notes-intelligence';
import { pageCorrectionSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** PATCH /api/v1/documents/:documentId/pages/:pageNumber — fix extraction. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string; pageNumber: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = pageCorrectionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { documentId, pageNumber } = await params;
  const page = Number(pageNumber);
  if (!Number.isInteger(page) || page < 1) {
    return jsonError('invalid_input', 'The page number must be a positive integer.', 400);
  }

  const result = await correctPage(auth.supabase, auth.user.id, documentId, page, parsed.data.textContent);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
