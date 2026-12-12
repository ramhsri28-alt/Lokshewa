import { checkAnswer } from '@modules/question-bank';
import { checkPracticeAnswerSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * Topic practice only: check one answered question.
 * A subject test or a simulation refuses here, so no key leaves the server.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = checkPracticeAnswerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { attemptId } = await params;
  const result = await checkAnswer(
    auth.supabase,
    auth.user.id,
    attemptId,
    parsed.data.questionReference,
  );
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
