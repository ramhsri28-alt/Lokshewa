import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { mapDatabaseError } from './errors';

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  status: 'new' | 'got_it' | 'review_again';
}

export interface NoteStudyExtras {
  noteId: string;
  userId: string;
  flashcards: Flashcard[];
  mnemonics: string[];
  updatedAt: string;
}

interface Row {
  id: string;
  user_id: string;
  note_id: string;
  flashcards: unknown;
  mnemonics: unknown;
  updated_at: string;
}

const COLUMNS = 'id, user_id, note_id, flashcards, mnemonics, updated_at';

function toExtras(row: Row): NoteStudyExtras {
  return {
    noteId: row.note_id,
    userId: row.user_id,
    flashcards: Array.isArray(row.flashcards) ? (row.flashcards as Flashcard[]) : [],
    mnemonics: Array.isArray(row.mnemonics) ? (row.mnemonics as string[]) : [],
    updatedAt: row.updated_at,
  };
}

export async function getNoteStudyExtras(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<ApiResult<NoteStudyExtras | null>> {
  const { data, error } = await client
    .from('note_study_extras')
    .select(COLUMNS)
    .eq('user_id', userId)
    .eq('note_id', noteId)
    .maybeSingle<Row>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  if (!data) return { data: null, error: null };
  return { data: toExtras(data), error: null };
}

export async function upsertNoteStudyExtras(
  client: SupabaseClient,
  userId: string,
  noteId: string,
  values: { flashcards?: Flashcard[]; mnemonics?: string[] },
): Promise<ApiResult<NoteStudyExtras>> {
  const payload: Record<string, unknown> = {
    user_id: userId,
    note_id: noteId,
    updated_at: new Date().toISOString(),
  };
  if (values.flashcards) payload.flashcards = values.flashcards;
  if (values.mnemonics) payload.mnemonics = values.mnemonics;

  const { data, error } = await client
    .from('note_study_extras')
    .upsert(payload, { onConflict: 'user_id,note_id' })
    .select(COLUMNS)
    .single<Row>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toExtras(data), error: null };
}
