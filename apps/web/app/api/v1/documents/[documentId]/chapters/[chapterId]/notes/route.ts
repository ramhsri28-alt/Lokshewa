import { createChapterNotesDraft } from '@modules/notes-intelligence';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * POST /api/v1/documents/:documentId/chapters/:chapterId/notes
 * Build a chapter-notes draft from the extracted text. It is deterministic: the
 * page text is copied with page markers, marked `generated`, and needs review.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { chapterId } = await params;
  const result = await createChapterNotesDraft(auth.supabase, auth.user.id, chapterId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
