import { bookmarkArticleSchema } from '@shared/schemas/current-affairs';
import { addBookmark, listBookmarks, removeBookmark } from '@services/database/news-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/current-affairs/bookmarks — the signed-in user's own list. */
export async function GET(): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const result = await listBookmarks(auth.supabase, auth.user.id);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'Bookmarks could not be read.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}

/** POST /api/v1/current-affairs/bookmarks — save one article for later. */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = bookmarkArticleSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the article.', 400, zodErrorDetails(parsed.error));
  }

  const result = await addBookmark(
    auth.supabase,
    auth.user.id,
    parsed.data.articleId,
    parsed.data.note ?? null,
  );
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk({ articleId: parsed.data.articleId, saved: true }));
}

/** DELETE /api/v1/current-affairs/bookmarks?articleId=… — remove one bookmark. */
export async function DELETE(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const articleId = new URL(request.url).searchParams.get('articleId') ?? '';
  const parsed = bookmarkArticleSchema.safeParse({ articleId });
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the article.', 400, zodErrorDetails(parsed.error));
  }

  const result = await removeBookmark(auth.supabase, auth.user.id, parsed.data.articleId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk({ articleId: parsed.data.articleId, saved: false }));
}
