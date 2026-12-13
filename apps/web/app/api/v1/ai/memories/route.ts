import { createMemoryService } from '@modules/ai-assistant';
import { createMemorySchema } from '@shared/schemas/ai';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/ai/memories — saved memory of the signed-in user. */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const category = url.searchParams.get('category');
  const status = url.searchParams.get('status');
  const service = createMemoryService(auth.supabase);
  const result = await service.list(auth.user.id, {
    ...(category ? { category: category as never } : {}),
    ...(status ? { status: status as never } : {}),
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

/** POST /api/v1/ai/memories — save one memory the user asked for. */
export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createMemorySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const service = createMemoryService(auth.supabase);
  const result = await service.remember({
    userId: auth.user.id,
    category: parsed.data.category,
    content: parsed.data.content,
    sourceReference: parsed.data.sourceReference,
    sourceDocumentId: parsed.data.sourceDocumentId,
    verified: parsed.data.verified,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
