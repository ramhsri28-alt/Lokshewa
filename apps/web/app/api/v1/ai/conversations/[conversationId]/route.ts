import {
  deleteConversationRow,
  getConversationForUser,
  listMessagesForConversation,
} from '@services/database/ai-repository';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/** GET /api/v1/ai/conversations/:id — one conversation with its turns. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { conversationId } = await params;
  const conversation = await getConversationForUser(auth.supabase, auth.user.id, conversationId);
  if (conversation.error) {
    return jsonError(
      conversation.error.code,
      conversation.error.message,
      statusForError(conversation.error.code),
    );
  }
  if (!conversation.data) {
    return jsonError('not_found', 'That conversation was not found.', 404);
  }

  const messages = await listMessagesForConversation(auth.supabase, conversationId);
  if (messages.error) {
    return jsonError(messages.error.code, messages.error.message, statusForError(messages.error.code));
  }
  return noStore(jsonOk({ conversation: conversation.data, messages: messages.data }));
}

/** DELETE /api/v1/ai/conversations/:id — remove the conversation and its turns. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ conversationId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { conversationId } = await params;
  const result = await deleteConversationRow(auth.supabase, auth.user.id, conversationId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
