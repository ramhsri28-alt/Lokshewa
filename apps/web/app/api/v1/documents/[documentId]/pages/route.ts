import { getDocumentForUser, listPages } from '@services/database/documents-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/** GET /api/v1/documents/:documentId/pages — extracted text by page. */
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

  const pages = await listPages(auth.supabase, documentId);
  if (pages.error) {
    return jsonError(pages.error.code, pages.error.message, statusForError(pages.error.code));
  }
  return noStore(jsonOk({ document: document.data, pages: pages.data }));
}
