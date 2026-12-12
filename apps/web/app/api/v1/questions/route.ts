import {
  createQuestion,
  listQuestionsForUser,
  questionStats,
} from '@modules/question-bank';
import { createQuestionSchema, questionFilterSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/questions?paperId=&status=&search= ; POST creates a draft. */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const raw = {
    paperId: url.searchParams.get('paperId') ?? undefined,
    subjectId: url.searchParams.get('subjectId') ?? undefined,
    chapterId: url.searchParams.get('chapterId') ?? undefined,
    topicId: url.searchParams.get('topicId') ?? undefined,
    documentId: url.searchParams.get('documentId') ?? undefined,
    status: url.searchParams.get('status') ?? undefined,
    difficulty: url.searchParams.get('difficulty') ?? undefined,
    tag: url.searchParams.get('tag') ?? undefined,
    search: url.searchParams.get('search') ?? undefined,
    unmappedOnly: url.searchParams.get('unmappedOnly') === 'true' ? true : undefined,
    limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : undefined,
  };
  const parsed = questionFilterSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the question filters.', 400, zodErrorDetails(parsed.error));
  }

  const result = await listQuestionsForUser(auth.supabase, auth.user.id, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }

  return noStore(
    jsonOk({
      questions: result.data.questions,
      tags: result.data.tags,
      stats: questionStats(result.data.questions),
      total: result.data.total,
    }),
  );
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const result = await createQuestion(auth.supabase, auth.user.id, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
