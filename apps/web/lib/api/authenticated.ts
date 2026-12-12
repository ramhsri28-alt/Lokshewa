import type { SupabaseClient } from '@supabase/supabase-js';
import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import type { SignedInUser } from '@shared/types/profile';
import { jsonError } from './responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * Resolve the signed-in user for an API route.
 *
 * Ownership is checked again in every repository query and by row-level
 * security. This helper only answers "is there a verified session?".
 */
export type ApiAuth =
  | { ok: true; supabase: SupabaseClient; user: SignedInUser }
  | { ok: false; response: Response };

export async function requireApiUser(): Promise<ApiAuth> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) {
      return { ok: false, response: jsonError('unauthenticated', 'Sign in first.', 401) };
    }
    return { ok: true, supabase, user };
  } catch (error) {
    if (error instanceof ConfigError) {
      return { ok: false, response: jsonError('config_error', error.message, 503) };
    }
    return {
      ok: false,
      response: jsonError('server_error', 'The session could not be checked.', 500),
    };
  }
}
