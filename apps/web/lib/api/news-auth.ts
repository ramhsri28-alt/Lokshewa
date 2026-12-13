import { isAppOwner } from '@services/database/news-repository';
import { requireApiUser, type ApiAuth } from './authenticated';
import { jsonError } from './responses';

/**
 * Owner check for Current Affairs management routes.
 *
 * A signed-in user is not enough. The database function is_app_owner() is
 * the authority, and this helper asks it on every request.
 */
export async function requireNewsOwner(): Promise<ApiAuth & { isOwner?: boolean }> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth;

  const owner = await isAppOwner(auth.supabase);
  if (owner.error) {
    return {
      ok: false,
      response: jsonError(owner.error.code, owner.error.message, 500),
    };
  }
  if (!owner.data) {
    return {
      ok: false,
      response: jsonError(
        'forbidden',
        'Only the account owner can manage news sources.',
        403,
      ),
    };
  }
  return { ...auth, isOwner: true };
}
