import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { loadPracticeAttempt } from '@modules/question-bank/practice-service';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/** GET /api/v1/examination/attempts/digital/:attemptId — load a digital OMR attempt. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const { attemptId } = await params;
    const result = await loadPracticeAttempt(supabase, user.id, attemptId);
    if (result.error) return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
    return noStore(jsonOk(result.data));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The attempt could not be loaded.', 500);
  }
}
