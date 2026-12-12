import { getQuestionDetail, updateQuestion } from '@modules/question-bank';
import { updateQuestionSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** One question with its options, key, sources, versions and review history. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ questionId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { questionId } = await params;
  const result = await getQuestionDetail(auth.supabase, auth.user.id, questionId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ questionId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { questionId } = await params;
  const result = await updateQuestion(auth.supabase, auth.user.id, questionId, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
