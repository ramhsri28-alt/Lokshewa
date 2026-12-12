import { createDocumentSection } from '@modules/notes-intelligence';
import { createDocumentSectionSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** POST /api/v1/documents/:documentId/chapters/:chapterId/sections */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ chapterId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createDocumentSectionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { chapterId } = await params;
  const result = await createDocumentSection(auth.supabase, auth.user.id, chapterId, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
