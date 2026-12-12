import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { startPractice } from '@modules/question-bank/practice-service';
import { startPracticeSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { zodErrorDetails } from '@/lib/api/zod-details';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/** POST /api/v1/examination/attempts/digital/start — start a digital OMR attempt. */
export async function POST(request: Request): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const body = await request.json().catch(() => null);
    const parsed = startPracticeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
    }
    if (parsed.data.mode === 'topic_practice') {
      return jsonError('invalid_input', 'Digital OMR uses a timed test or a full simulation.', 400);
    }

    const result = await startPractice(supabase, user.id, parsed.data);
    if (result.error) return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
    return noStore(jsonOk(result.data, 201));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The digital attempt could not be created.', 500);
  }
}
