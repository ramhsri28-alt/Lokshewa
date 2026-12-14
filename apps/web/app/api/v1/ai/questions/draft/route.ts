import { generateDraftQuestions } from '@modules/ai-assistant';
import { createOwnerAwareAiRouter } from '@modules/ai-settings/resolve';
import { draftQuestionsSchema } from '@shared/schemas/ai';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * POST /api/v1/ai/questions/draft — practice questions from the user's sources.
 *
 * The result is stored in `ai_generated_questions` as a draft only. It never
 * enters the official question bank.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = draftQuestionsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const result = await generateDraftQuestions({
    client: auth.supabase,
    router: await createOwnerAwareAiRouter({ supabase: auth.supabase, userId: auth.user.id }),
    userId: auth.user.id,
    documentId: parsed.data.documentId,
    topic: parsed.data.topic,
    count: parsed.data.count,
    language: parsed.data.language,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
