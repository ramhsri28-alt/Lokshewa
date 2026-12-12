import { loadPracticeAttempt } from '@modules/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * One attempt with its saved answers. The snapshot has no correct option, so this
 * response is safe to send while the test is open.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { attemptId } = await params;
  const result = await loadPracticeAttempt(auth.supabase, auth.user.id, attemptId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
