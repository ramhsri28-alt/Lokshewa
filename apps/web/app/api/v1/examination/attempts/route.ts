import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { listAttemptsForUser } from '@services/database/attempts-repository';
import { createAttempt } from '@modules/examination/attempt-service';
import { createAttemptSchema } from '@shared/schemas/examination';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { zodErrorDetails } from '@/lib/api/zod-details';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/** GET /api/v1/examination/attempts — the signed-in user's attempts. */
export async function GET(): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const result = await listAttemptsForUser(supabase, user.id);
    if (result.error) return jsonError(result.error.code, result.error.message, 500);
    return noStore(jsonOk({ attempts: result.data }));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The attempt list failed.', 500);
  }
}

/**
 * POST /api/v1/examination/attempts — create a draft attempt.
 * The paper must have an approved, active and complete configuration.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const body = await request.json().catch(() => null);
    const parsed = createAttemptSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        'invalid_input',
        'Check the request body.',
        400,
        zodErrorDetails(parsed.error),
      );
    }

    const result = await createAttempt(supabase, user.id, parsed.data.paperCode);
    if (result.error) {
      return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
    }
    return noStore(jsonOk(result.data, 201));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The attempt could not be created.', 500);
  }
}
