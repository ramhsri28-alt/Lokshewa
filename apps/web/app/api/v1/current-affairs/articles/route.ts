import { newsListQuerySchema } from '@shared/schemas/current-affairs';
import { listNewsArticles } from '@services/database/news-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/current-affairs/articles — signed-in article list with filters. */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const params = new URL(request.url).searchParams;
  const parsed = newsListQuerySchema.safeParse({
    q: params.get('q') ?? undefined,
    category: params.get('category') ?? undefined,
    language: params.get('language') ?? undefined,
    sourceId: params.get('sourceId') ?? undefined,
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
    limit: params.get('limit') ?? undefined,
    offset: params.get('offset') ?? undefined,
  });
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the filters.', 400, zodErrorDetails(parsed.error));
  }

  const result = await listNewsArticles(auth.supabase, {
    query: parsed.data.q,
    category: parsed.data.category,
    language: parsed.data.language,
    sourceId: parsed.data.sourceId,
    fromDate: parsed.data.from,
    toDate: parsed.data.to,
    limit: parsed.data.limit,
    offset: parsed.data.offset,
  });
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'Articles could not be read.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}
