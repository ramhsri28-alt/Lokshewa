import { NEWS_DIGEST } from '@shared/constants/current-affairs';
import { digestQuerySchema } from '@shared/schemas/current-affairs';
import { buildDigest } from '@modules/current-affairs/study';
import {
  countArticlesByCategory,
  listNewsArticles,
} from '@services/database/news-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * GET /api/v1/current-affairs/digest?days=7 — signed-in review digest.
 * Counts are real rows in the window; the top list is the newest articles.
 */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const params = new URL(request.url).searchParams;
  const parsed = digestQuerySchema.safeParse({
    days: params.get('days') ?? String(NEWS_DIGEST.defaultDays),
  });
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the digest window.', 400, zodErrorDetails(parsed.error));
  }

  const nowMs = Date.now();
  const days = parsed.data.days;
  const from = new Date(nowMs - days * 24 * 60 * 60 * 1000);
  const to = new Date(nowMs);
  const fromDate = from.toISOString().slice(0, 10);
  const toDate = to.toISOString().slice(0, 10);

  const [counts, top] = await Promise.all([
    countArticlesByCategory(auth.supabase, from.toISOString(), to.toISOString()),
    listNewsArticles(auth.supabase, {
      fromDate,
      toDate,
      limit: NEWS_DIGEST.topArticles,
      offset: 0,
    }),
  ]);

  const failure = counts.error ?? top.error;
  if (failure) {
    return jsonError(failure.code, failure.message, statusForError(failure.code));
  }

  return noStore(
    jsonOk(
      buildDigest({
        days,
        categories: counts.data ?? [],
        topArticles: top.data?.articles ?? [],
        nowMs,
      }),
    ),
  );
}
