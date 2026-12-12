import { submitPractice } from '@modules/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * Submit once. A second submit returns the same stored result instead of grading
 * again or writing a second result.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { attemptId } = await params;
  const result = await submitPractice(auth.supabase, auth.user.id, attemptId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
