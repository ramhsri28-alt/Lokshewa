import { answerQuestion } from '@modules/ai-assistant';
import { createOwnerAwareAiRouter } from '@modules/ai-settings/resolve';
import { chatRequestSchema } from '@shared/schemas/ai';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/ai/chat — one answered study question.
 *
 * The answer is built from the signed-in user's own sources. With no provider
 * configured the route answers 503 and stores nothing. A refusal (for example
 * an answer-key request during an attempt) stores nothing either.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const result = await answerQuestion({
    client: auth.supabase,
    router: await createOwnerAwareAiRouter({ supabase: auth.supabase, userId: auth.user.id }),
    userId: auth.user.id,
    message: parsed.data.message,
    conversationId: parsed.data.conversationId,
    documentId: parsed.data.documentId,
    language: parsed.data.language,
  });
  if (result.error) {
    return noStore(jsonError(result.error.code, result.error.message, statusForError(result.error.code)));
  }
  return noStore(jsonOk(result.data));
}
