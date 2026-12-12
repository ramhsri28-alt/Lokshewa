import { savePracticeAnswers } from '@modules/question-bank';
import { savePracticeAnswersSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** Save selected options and marks. An open attempt accepts changes. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = savePracticeAnswersSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { attemptId } = await params;
  const result = await savePracticeAnswers(
    auth.supabase,
    auth.user.id,
    attemptId,
    parsed.data.answers,
  );
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk({ questions: result.data }));
}
