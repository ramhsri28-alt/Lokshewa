import { suggestChapters } from '@modules/notes-intelligence';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * POST /api/v1/documents/:documentId/chapters/suggest
 * Create chapter suggestions from detected headings. Every row stays `suggested`
 * and `detected` until the user confirms it, and nothing is created when the
 * text gives no evidence.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { documentId } = await params;
  const result = await suggestChapters(auth.supabase, auth.user.id, documentId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk({ chapters: result.data }, 201));
}
