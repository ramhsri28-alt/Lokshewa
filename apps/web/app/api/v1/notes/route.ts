import { createNote } from '@modules/notes-intelligence';
import { listNotesForUser } from '@services/database/notes-repository';
import { createNoteSchema, noteKindSchema, noteStatusSchema } from '@shared/schemas/library';
import { jsonError, jsonOk, noStore, statusForError } from '@/lib/api/responses';
import { requireApiUser } from '@/lib/api/authenticated';
import { zodErrorDetails } from '@/lib/api/zod-details';

/** GET /api/v1/notes?documentId=&status=&kind= ; POST creates one note. */
export async function GET(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const documentId = url.searchParams.get('documentId') ?? undefined;
  const statusParam = url.searchParams.get('status');
  const kindParam = url.searchParams.get('kind');

  const status = statusParam ? noteStatusSchema.safeParse(statusParam) : null;
  if (status && !status.success) {
    return jsonError('invalid_input', 'Unknown note status filter.', 400);
  }
  const kind = kindParam ? noteKindSchema.safeParse(kindParam) : null;
  if (kind && !kind.success) {
    return jsonError('invalid_input', 'Unknown note kind filter.', 400);
  }

  const result = await listNotesForUser(auth.supabase, auth.user.id, {
    documentId,
    status: status?.success ? status.data : undefined,
    kind: kind?.success ? kind.data : undefined,
  });
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk({ notes: result.data }));
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = createNoteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('invalid_input', 'Check the request body.', 400, zodErrorDetails(parsed.error));
  }

  const result = await createNote(auth.supabase, auth.user.id, parsed.data);
  if (result.error) {
    return jsonError(result.error.code, result.error.message, statusForError(result.error.code));
  }
  return noStore(jsonOk(result.data, 201));
}
