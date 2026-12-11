import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { getProfile } from '@services/database/profiles-repository';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * GET /api/v1/auth/session
 * Auth: optional. Answers whether a verified session exists.
 * Shape: { data: { user, profile } | null, error: null }
 */
export async function GET(): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);

    if (!user) {
      const response = jsonOk(null, 200);
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }

    const profileResult = await getProfile(supabase, user.id);
    return noStore(jsonOk({ user, profile: profileResult.data }));
  } catch (error) {
    if (error instanceof ConfigError) {
      return jsonError('config_error', error.message, 503);
    }
    return jsonError('server_error', 'The session check failed.', 500);
  }
}
