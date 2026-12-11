import type { SupabaseClient } from '@supabase/supabase-js';
import type { SignedInUser } from '../../shared/types/profile';

/**
 * Read the signed-in user from a verified session.
 *
 * Uses `auth.getClaims()`, which verifies the token signature. Never trust
 * `auth.getSession()` on the server: it reads the cookie without checking it.
 * If verification fails, the answer is `null`, never a guessed user id.
 */
export interface ClaimsLike {
  sub?: string;
  email?: string | null;
}

export async function getSignedInUser(client: SupabaseClient): Promise<SignedInUser | null> {
  try {
    const { data, error } = await client.auth.getClaims();
    if (error) return null;
    const claims = data?.claims as ClaimsLike | undefined;
    if (!claims?.sub) return null;
    return { id: claims.sub, email: claims.email ?? null };
  } catch {
    return null;
  }
}
