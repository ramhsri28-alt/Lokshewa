import { after } from 'next/server';
import { listDocuments, processDocumentById, uploadDocument } from '@modules/notes-intelligence';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';

/**
 * GET /api/v1/documents — the signed-in user's documents and storage usage.
 * POST /api/v1/documents — upload one file (multipart `file`, optional `title`
 * and `description`). Processing starts after the response, so a large file does
 * not hold the upload open.
 */
export async function GET(): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const result = await listDocuments(auth.supabase, auth.user.id);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data));
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const form = await request.formData().catch(() => null);
  if (!form) return jsonError('invalid_input', 'Send the file as a multipart form.', 400);

  const file = form.get('file');
  if (!(file instanceof File)) {
    return jsonError('invalid_input', 'A file is required.', 400);
  }
  if (file.size === 0) {
    return jsonError('invalid_input', 'The file is empty.', 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const titleValue = form.get('title');
  const descriptionValue = form.get('description');
  const topicValue = form.get('topic');

  const result = await uploadDocument(auth.supabase, auth.user.id, {
    fileName: file.name,
    mimeType: file.type || null,
    bytes,
    title: typeof titleValue === 'string' ? titleValue : null,
    description: typeof descriptionValue === 'string' ? descriptionValue : null,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }

  const { supabase, user } = auth;
  const documentId = result.data.id;
  after(async () => {
    await processDocumentById(supabase, user.id, documentId, {
      noteTopic: typeof topicValue === 'string' && topicValue.trim().length > 0 ? topicValue.trim() : undefined,
      autoSaveNotes: true,
    });
  });

  return noStore(jsonOk(result.data, 201));
}
