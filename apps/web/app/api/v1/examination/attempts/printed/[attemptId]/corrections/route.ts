import { ConfigError } from '@services/config/env';
import { getSignedInUser } from '@services/authentication/session';
import { savePrintedCorrection } from '@modules/omr/printed-service';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { z } from 'zod';

const correctionSchema = z.object({
  scanId: z.string().min(1),
  questionPosition: z.number().int().min(1),
  correctedOption: z.number().int().min(1).nullable(),
  action: z.enum(['accept', 'correct', 'invalidate', 'unanswered']),
  note: z.string().max(500).nullable().default(null),
});

/** POST /api/v1/examination/attempts/printed/:attemptId/corrections — save one manual correction. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ attemptId: string }> },
): Promise<Response> {
  try {
    const supabase = await createServerSupabaseClient();
    const user = await getSignedInUser(supabase);
    if (!user) return jsonError('unauthenticated', 'Sign in first.', 401);

    const parsed = correctionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return jsonError('invalid_input', 'Check the correction fields.', 400);
    if (parsed.data.action === 'correct' && parsed.data.correctedOption === null) {
      return jsonError('invalid_input', 'Choose the corrected option.', 400);
    }

    const { attemptId } = await params;
    const result = await savePrintedCorrection(supabase, user.id, attemptId, parsed.data);
    if (result.error) return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
    return noStore(jsonOk(result.data));
  } catch (error) {
    if (error instanceof ConfigError) return jsonError('config_error', error.message, 503);
    return jsonError('server_error', 'Correction save failed.', 500);
  }
}
