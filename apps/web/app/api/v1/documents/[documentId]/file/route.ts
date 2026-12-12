import { signedFileUrl } from '@modules/notes-intelligence';
import { jsonError, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * GET /api/v1/documents/:documentId/file
 * Redirect to a short-lived signed link for the private original file. The
 * ownership check runs first, so another user's file is never linked.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { documentId } = await params;
  const result = await signedFileUrl(auth.supabase, auth.user.id, documentId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }

  return new Response(null, {
    status: 302,
    headers: { location: result.data, 'cache-control': 'no-store' },
  });
}
