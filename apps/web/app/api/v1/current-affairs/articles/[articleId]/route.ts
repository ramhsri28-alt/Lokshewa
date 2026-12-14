import { setArticleTopicSchema } from '@shared/schemas/current-affairs';
import { getNewsArticle, setArticleSyllabusTopic } from '@services/database/news-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * PATCH /api/v1/current-affairs/articles/[articleId] — owner only.
 * Links an article to one verified syllabus topic, or clears the link.
 * Nothing is inferred: the owner picks the topic.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ articleId: string }> },
): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const { articleId } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = setArticleTopicSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the topic.', 400, zodErrorDetails(parsed.error));
  }

  const exists = await getNewsArticle(auth.supabase, articleId);
  if (exists.error || !exists.data) {
    const error = exists.error ?? { code: 'not_found' as const, message: 'That article was not found.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }

  const result = await setArticleSyllabusTopic(auth.supabase, articleId, parsed.data.syllabusTopicId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk({ articleId, syllabusTopicId: parsed.data.syllabusTopicId }));
}
