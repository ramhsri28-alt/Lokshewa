import { deleteNote, loadNoteBundle, mapNoteToSyllabus, updateNote } from '@modules/notes-intelligence';
import { updateNoteSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** One note with its source references, its document and its chapter. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { noteId } = await params;
  const result = await loadNoteBundle(auth.supabase, auth.user.id, noteId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateNoteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { noteId } = await params;
  const patch = parsed.data;

  if (patch.syllabusTopicId !== undefined || patch.syllabusMappingStatus !== undefined) {
    const mapped = await mapNoteToSyllabus(auth.supabase, auth.user.id, noteId, {
      syllabusTopicId: patch.syllabusTopicId ?? null,
      syllabusMappingStatus: patch.syllabusMappingStatus,
    });
    if (mapped.error) {
      return jsonError(mapped.error.code, mapped.error.message, statusForError(mapped.error.code));
    }
  }

  const result = await updateNote(auth.supabase, auth.user.id, noteId, {
    title: patch.title,
    body: patch.body,
    language: patch.language,
    kind: patch.kind,
    sourcePages: patch.sourcePages,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { noteId } = await params;
  const result = await deleteNote(auth.supabase, auth.user.id, noteId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
