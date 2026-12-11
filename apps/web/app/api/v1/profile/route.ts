import { z } from 'zod';
import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { getProfile, updateProfileDisplayName } from '@services/database/profiles-repository';
import { profileUpdateSchema } from '@shared/schemas/preferences';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/** GET /api/v1/profile — the signed-in user's profile. */
export async function GET(): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const result = await getProfile(supabase, user.id);
    if (result.error) {
      return jsonError(result.error.code, result.error.message, 400);
    }
    return noStore(jsonOk(result.data));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'The profile request failed.', 500);
  }
}

/** PATCH /api/v1/profile — change the display name. */
export async function PATCH(request: Request): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const body = await request.json().catch(() => null);
    const parsed = profileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      const details: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        details[key] = [...(details[key] ?? []), issue.message];
      }
      return jsonError('invalid_input', 'Check the request body.', 400, details);
    }

    const result = await updateProfileDisplayName(supabase, user.id, parsed.data.displayName);
    if (result.error) return jsonError(result.error.code, result.error.message, 400);
    return noStore(jsonOk(result.data));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    if (error instanceof z.ZodError) return jsonError('invalid_input', 'Check the request body.', 400);
    return jsonError('server_error', 'The profile update failed.', 500);
  }
}
