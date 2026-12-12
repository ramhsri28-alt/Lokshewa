import { createChapter } from '@modules/notes-intelligence';
import { getDocumentForUser, listChapters } from '@services/database/documents-repository';
import { createChapterSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/documents/:documentId/chapters; POST creates one by hand or from a detected range. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { documentId } = await params;
  const document = await getDocumentForUser(auth.supabase, auth.user.id, documentId);
  if (document.error) {
    return jsonError(document.error.code, document.error.message, statusForError(document.error.code));
  }
  if (!document.data) return jsonError('not_found', 'That document was not found.', 404);

  const chapters = await listChapters(auth.supabase, documentId);
  if (chapters.error) {
    return jsonError(chapters.error.code, chapters.error.message, statusForError(chapters.error.code));
  }
  return noStore(jsonOk({ chapters: chapters.data }));
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createChapterSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { documentId } = await params;
  const result = await createChapter(auth.supabase, auth.user.id, documentId, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
