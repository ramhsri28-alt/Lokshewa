import { changeQuestionStatus } from '@modules/question-bank';
import { changeQuestionStatusSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** Approve, reject, archive or return a question. The history keeps every step. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ questionId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = changeQuestionStatusSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { questionId } = await params;
  const result = await changeQuestionStatus(
    auth.supabase,
    auth.user.id,
    questionId,
    parsed.data.status,
    parsed.data.reason,
  );
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
