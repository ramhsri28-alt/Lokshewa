import { mapChapterToSyllabus, removeChapter, updateChapter } from '@modules/notes-intelligence';
import { updateChapterSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** PATCH renames or re-ranges a chapter, confirms a suggestion, or maps it. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ documentId: string; chapterId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateChapterSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const { chapterId } = await params;
  const patch = parsed.data;

  if (patch.syllabusTopicId !== undefined || patch.syllabusMappingStatus !== undefined) {
    const mapped = await mapChapterToSyllabus(auth.supabase, auth.user.id, chapterId, {
      syllabusTopicId: patch.syllabusTopicId ?? null,
      syllabusMappingStatus: patch.syllabusMappingStatus,
    });
    if (mapped.error) {
      return jsonError(mapped.error.code, mapped.error.message, statusForError(mapped.error.code));
    }
  }

  const result = await updateChapter(auth.supabase, auth.user.id, chapterId, {
    title: patch.title,
    pageStart: patch.pageStart,
    pageEnd: patch.pageEnd,
    status: patch.status,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ documentId: string; chapterId: string }> },
): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const { chapterId } = await params;
  const result = await removeChapter(auth.supabase, auth.user.id, chapterId);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}
