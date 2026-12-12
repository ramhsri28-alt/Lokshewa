import { generateQuestions } from '@modules/question-bank';
import { generateQuestionsSchema } from '@shared/schemas/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/**
 * Generate candidates from extracted pages.
 *
 * With no provider this answers 503 `provider_not_configured` and stores
 * nothing. It never invents a question.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = generateQuestionsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }
  const autoApprove =
    body && typeof body === 'object' && (body as { autoApprove?: unknown }).autoApprove === true;

  const result = await generateQuestions(auth.supabase, auth.user.id, {
    ...parsed.data,
    autoApprove,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
