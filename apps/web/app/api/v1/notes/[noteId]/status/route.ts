import { changeNoteStatus } from '@modules/notes-intelligence';
import { changeNoteStatusSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/notes/:noteId/status
 * Move a note through draft → review → approved or rejected. Approval needs a
 * body and at least one source page.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = changeNoteStatusSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { noteId } = await params;
  const result = await changeNoteStatus(auth.supabase, auth.user.id, noteId, parsed.data.status);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
