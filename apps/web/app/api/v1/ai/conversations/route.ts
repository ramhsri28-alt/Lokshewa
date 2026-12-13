import { listConversationsForUser } from '@services/database/ai-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/** GET /api/v1/ai/conversations — the signed-in user's conversations. */
export async function GET(): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const result = await listConversationsForUser(auth.supabase, auth.user.id);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
