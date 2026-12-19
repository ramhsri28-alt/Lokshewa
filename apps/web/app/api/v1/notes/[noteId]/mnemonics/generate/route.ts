import { NextRequest } from 'next/server';
import { requireApiUser } from '@/lib/api/authenticated';
import { jsonError, jsonOk, noStore } from '@/lib/api/responses';
import { createOwnerAwareAiRouter } from '@modules/ai-settings/resolve';
import { upsertNoteStudyExtras } from '@services/database/study-extras-repository';

export async function POST(_request: NextRequest, context: { params: Promise<{ noteId: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const { noteId } = await context.params;

  const { data: note, error: noteError } = await auth.supabase
    .from('study_notes')
    .select('title, body')
    .eq('id', noteId)
    .eq('user_id', auth.user.id)
    .maybeSingle<{ title: string; body: string }>();
  if (noteError || !note) {
    return noStore(jsonError('not_found', 'This note could not be found.', 404));
  }

  const router = await createOwnerAwareAiRouter({ supabase: auth.supabase, userId: auth.user.id });
  const prompt = `Create short memory tricks (mnemonics) for the key facts in this note. Use a short Nepali or English phrase, acronym or story. Return ONLY a JSON array of strings. Note title: ${note.title}\n\n${note.body}`;
  const result = await router.generate({
    userId: auth.user.id,
    messages: [{ role: 'user', content: prompt }],
    maxOutputTokens: 800,
    temperature: 0.6,
  });
  if (result.error || !result.data) {
    return noStore(jsonError(result.error?.code ?? 'provider_unavailable', result.error?.message ?? 'AI failed.', 503));
  }

  let mnemonics: string[] = [];
  try {
    const match = result.data.text.match(/\[[\s\S]*\]/);
    const parsed = JSON.parse(match ? match[0] : result.data.text);
    if (Array.isArray(parsed)) {
      mnemonics = parsed.map((x: unknown) => String(x)).filter(Boolean).slice(0, 12);
    }
  } catch {
    mnemonics = [];
  }

  if (mnemonics.length === 0) {
    return noStore(jsonError('provider_unavailable', 'The AI did not return usable mnemonics. Try again.', 503));
  }

  const saved = await upsertNoteStudyExtras(auth.supabase, auth.user.id, noteId, { mnemonics });
  if (saved.error) return noStore(jsonError(saved.error.code, saved.error.message, 400));
  return noStore(jsonOk({ extras: saved.data }));
}
