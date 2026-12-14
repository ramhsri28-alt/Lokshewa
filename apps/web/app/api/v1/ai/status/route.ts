import { createOwnerAwareAiRouter } from '@modules/ai-settings/resolve';
import { jsonOk, noStore } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * GET /api/v1/ai/status — which provider is active.
 *
 * Names and models only. No key, no base URL and no secret is returned.
 */
export async function GET(): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const router = await createOwnerAwareAiRouter({ supabase: auth.supabase, userId: auth.user.id });
  return noStore(jsonOk(router.describe()));
}
