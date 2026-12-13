import { summariseConversation } from '@modules/ai-assistant';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * POST /api/v1/ai/conversations/:id/summary
 *
 * Save a short summary of a conversation the user owns as memory. The row is
 * saved unconfirmed: the text is machine-made, so the user confirms or deletes
 * it. Nothing is saved unless the user asks for it.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { conversationId } = await params;
  const result = await summariseConversation(auth.supabase, auth.user.id, conversationId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
