import { createNewsSourceSchema } from '@shared/schemas/current-affairs';
import { listNewsSources } from '@services/database/news-repository';
import { createSource } from '@modules/current-affairs/source-service';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { requireNewsOwner } from '@/lib/api/news-auth';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/current-affairs/sources — sources a signed-in user can see. */
export async function GET(): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const result = await listNewsSources(auth.supabase);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'Sources could not be read.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data));
}

/** POST /api/v1/current-affairs/sources — owner only. Starts disabled by default. */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireNewsOwner();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createNewsSourceSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the source details.', 400, zodErrorDetails(parsed.error));
  }

  const result = await createSource(auth.supabase, parsed.data);
  if (result.error || !result.data) {
    const error = result.error ?? { code: 'server_error' as const, message: 'The source could not be saved.' };
    return jsonError(error.code, error.message, statusForError(error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
