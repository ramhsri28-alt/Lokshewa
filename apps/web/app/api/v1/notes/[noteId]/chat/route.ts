import { editNoteWithChat } from '@modules/notes-intelligence';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/** POST /api/v1/notes/:noteId/chat */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const instruction = typeof body?.instruction === 'string' ? body.instruction.trim() : '';
  if (instruction.length === 0) {
    return jsonError('invalid_input', 'Write an instruction for the note.', 400);
  }

  const { noteId } = await params;
  const result = await editNoteWithChat({
    client: auth.supabase,
    userId: auth.user.id,
    noteId,
    instruction,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}