import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { saveAnswers } from '@modules/examination/attempt-service';
import { saveAttemptAnswersSchema } from '@shared/schemas/examination';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { zodErrorDetails } from '@/lib/api/zod-details';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * PATCH /api/v1/examination/attempts/:attemptId/answers
 * Save selected options and review marks. Refused after submission.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const body = await request.json().catch(() => null);
    const parsed = saveAttemptAnswersSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        'invalid_input',
        'Check the request body.',
        400,
        zodErrorDetails(parsed.error),
      );
    }

    const { attemptId } = await params;
    const result = await saveAnswers(supabase, user.id, attemptId, parsed.data.answers);
    if (result.error) {
      return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
    }
    return noStore(jsonOk({ questions: result.data }));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The answers could not be saved.', 500);
  }
}
