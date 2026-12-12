import {
  deleteDocumentById,
  deleteOriginalFile,
  loadDocumentBundle,
  mapDocumentToSyllabus,
} from '@modules/notes-intelligence';
import { getDocumentForUser, updateDocumentRow } from '@services/database/documents-repository';
import { updateDocumentSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** A document detail view, or one document's retention actions. */

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { documentId } = await params;
  const result = await loadDocumentBundle(auth.supabase, auth.user.id, documentId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

/** PATCH — title, description or an optional syllabus mapping. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateDocumentSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { documentId } = await params;
  const patch = parsed.data;

  if (patch.syllabusTopicId !== undefined || patch.syllabusMappingStatus !== undefined) {
    const mapped = await mapDocumentToSyllabus(auth.supabase, auth.user.id, documentId, {
      syllabusTopicId: patch.syllabusTopicId ?? null,
      syllabusMappingStatus: patch.syllabusMappingStatus,
    });
    if (mapped.error) {
      return jsonError(mapped.error.code, mapped.error.message, statusForError(mapped.error.code));
    }
  }

  if (patch.title !== undefined || patch.description !== undefined) {
    const updated = await updateDocumentRow(auth.supabase, auth.user.id, documentId, {
      title: patch.title,
      description: patch.description,
    });
    if (updated.error) {
      return jsonError(updated.error.code, updated.error.message, statusForError(updated.error.code));
    }
  }

  const refreshed = await getDocumentForUser(auth.supabase, auth.user.id, documentId);
  if (refreshed.error) {
    return jsonError(refreshed.error.code, refreshed.error.message, statusForError(refreshed.error.code));
  }
  if (!refreshed.data) return jsonError('not_found', 'That document was not found.', 404);
  return noStore(jsonOk(refreshed.data));
}

/**
 * DELETE /api/v1/documents/:documentId
 * `?scope=original` removes only the original file and keeps extracted text and
 * notes. The default deletes the document and everything that belongs to it.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { documentId } = await params;
  const scope = new URL(request.url).searchParams.get('scope');

  const result =
    scope === 'original'
      ? await deleteOriginalFile(auth.supabase, auth.user.id, documentId)
      : await deleteDocumentById(auth.supabase, auth.user.id, documentId);

  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
