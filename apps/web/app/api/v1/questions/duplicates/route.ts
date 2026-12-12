import { z } from 'zod';
import { checkDuplicate } from '@modules/question-bank';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

const bodySchema = z.object({
  stem: z.string().trim().min(1).max(4000),
  excludeId: z.string().uuid().optional(),
});

/** Warn about exact and close duplicates before a save. */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const result = await checkDuplicate(
    auth.supabase,
    auth.user.id,
    parsed.data.stem,
    parsed.data.excludeId,
  );
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
