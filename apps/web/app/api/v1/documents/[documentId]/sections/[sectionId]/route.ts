import { removeDocumentSection, updateDocumentSection } from '@modules/notes-intelligence';
import { updateDocumentSectionSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** PATCH or DELETE one section of a chapter. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string; sectionId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateDocumentSectionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { documentId, sectionId } = await params;
  const result = await updateDocumentSection(auth.supabase, auth.user.id, documentId, sectionId, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ documentId: string; sectionId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { documentId, sectionId } = await params;
  const result = await removeDocumentSection(auth.supabase, auth.user.id, documentId, sectionId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
