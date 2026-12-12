import { createNoteRevision } from '@modules/notes-intelligence';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * POST /api/v1/notes/:noteId/revision
 * Copy an approved note into a new draft. The approved row is never changed.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { noteId } = await params;
  const result = await createNoteRevision(auth.supabase, auth.user.id, noteId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
