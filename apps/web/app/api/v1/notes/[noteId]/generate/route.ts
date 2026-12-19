import { generateAiNote } from '@modules/notes-intelligence';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/** POST /api/v1/notes/:noteId/generate */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { noteId } = await params;
  const result = await generateAiNote(auth.supabase, auth.user.id, noteId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}