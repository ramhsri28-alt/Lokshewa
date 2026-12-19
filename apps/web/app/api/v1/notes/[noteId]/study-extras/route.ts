import { NextRequest } from 'next/server';
import { requireApiUser } from '@/lib/api/authenticated';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { getNoteStudyExtras, upsertNoteStudyExtras } from '@services/database/study-extras-repository';

export async function GET(_request: NextRequest, context: { params: Promise<{ noteId: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { noteId } = await context.params;
  const result = await getNoteStudyExtras(auth.supabase, auth.user.id, noteId);
  if (result.error) return noStore(jsonError(result.error.code, result.error.message, 400));
  return noStore(jsonOk({ extras: result.data }));
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ noteId: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { noteId } = await context.params;
  const body = await request.json().catch(() => null);
  const flashcards = Array.isArray(body?.flashcards) ? body.flashcards : undefined;
  const mnemonics = Array.isArray(body?.mnemonics) ? body.mnemonics : undefined;
  const result = await upsertNoteStudyExtras(auth.supabase, auth.user.id, noteId, { flashcards, mnemonics });
  if (result.error) return noStore(jsonError(result.error.code, result.error.message, 400));
  return noStore(jsonOk({ extras: result.data }));
}
