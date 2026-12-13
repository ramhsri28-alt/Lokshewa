import { createMemoryService } from '@modules/ai-assistant';
import { updateMemorySchema } from '@shared/schemas/ai';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** PATCH /api/v1/ai/memories/:id — correct one memory. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ memoryId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { memoryId } = await params;
  const body = await request.json().catch(() => null);
  const parsed = updateMemorySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const service = createMemoryService(auth.supabase);
  const result = await service.update(auth.user.id, memoryId, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

/** DELETE /api/v1/ai/memories/:id — the user deletes a memory. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ memoryId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { memoryId } = await params;
  const service = createMemoryService(auth.supabase);
  const result = await service.forget(auth.user.id, memoryId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
