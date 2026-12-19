import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  GenerationSource,
  MappingStatus,
  NoteKind,
  NoteLanguage,
  NoteSource,
  NoteStatus,
  StudyNote,
} from '../../shared/types/library';
import { mapDatabaseError } from './errors';

/**
 * Study notes and their source references.
 * Every query is limited to the signed-in user, in addition to row-level security.
 */

const NOTE_COLUMNS =
  'id, user_id, document_id, chapter_id, section_id, kind, title, body, language, status, generation_source, generation_provider, ai_model, revision_of_note_id, syllabus_topic_id, syllabus_mapping_status, approved_at, rejected_at, last_reviewed_at, created_at, updated_at';

const SOURCE_COLUMNS = 'id, note_id, document_id, page_number, chapter_id, excerpt, created_at';

interface NoteRow {
  id: string;
  user_id: string;
  document_id: string | null;
  chapter_id: string | null;
  section_id: string | null;
  kind: string;
  title: string;
  body: string;
  language: string;
  status: string;
  generation_source: string;
  generation_provider: string | null;
  ai_model: string | null;
  revision_of_note_id: string | null;
  syllabus_topic_id: string | null;
  syllabus_mapping_status: string;
  approved_at: string | null;
  rejected_at: string | null;
  last_reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface SourceRow {
  id: string;
  note_id: string;
  document_id: string | null;
  page_number: number | null;
  chapter_id: string | null;
  excerpt: string | null;
  created_at: string;
}

export function toStudyNote(row: NoteRow): StudyNote {
  return {
    id: row.id,
    userId: row.user_id,
    documentId: row.document_id,
    chapterId: row.chapter_id,
    sectionId: row.section_id,
    kind: row.kind as NoteKind,
    title: row.title,
    body: row.body,
    language: row.language as NoteLanguage,
    status: row.status as NoteStatus,
    generationSource: row.generation_source as GenerationSource,
    generationProvider: row.generation_provider,
    aiModel: row.ai_model,
    revisionOfNoteId: row.revision_of_note_id,
    syllabusTopicId: row.syllabus_topic_id,
    syllabusMappingStatus: row.syllabus_mapping_status as MappingStatus,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    lastReviewedAt: row.last_reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSource(row: SourceRow): NoteSource {
  return {
    id: row.id,
    noteId: row.note_id,
    documentId: row.document_id,
    pageNumber: row.page_number,
    chapterId: row.chapter_id,
    excerpt: row.excerpt,
    createdAt: row.created_at,
  };
}

export interface NoteFilter {
  documentId?: string;
  chapterId?: string;
  status?: NoteStatus;
  kind?: NoteKind;
}

export async function listNotesForUser(
  client: SupabaseClient,
  userId: string,
  filter: NoteFilter = {},
): Promise<ApiResult<StudyNote[]>> {
  let query = client.from('study_notes').select(NOTE_COLUMNS).eq('user_id', userId);
  if (filter.documentId) query = query.eq('document_id', filter.documentId);
  if (filter.chapterId) query = query.eq('chapter_id', filter.chapterId);
  if (filter.status) query = query.eq('status', filter.status);
  if (filter.kind) query = query.eq('kind', filter.kind);

  const { data, error } = await query.order('updated_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as NoteRow[] | null)?.map(toStudyNote) ?? [], error: null };
}

export async function getNoteForUser(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<ApiResult<StudyNote | null>> {
  const { data, error } = await client
    .from('study_notes')
    .select(NOTE_COLUMNS)
    .eq('id', noteId)
    .eq('user_id', userId)
    .maybeSingle<NoteRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toStudyNote(data) : null, error: null };
}

export interface NewNoteValues {
  userId: string;
  documentId: string | null;
  chapterId: string | null;
  sectionId: string | null;
  kind: NoteKind;
  title: string;
  body: string;
  language: NoteLanguage;
  status: NoteStatus;
  generationSource: GenerationSource;
  generationProvider?: string | null;
  aiModel?: string | null;
  revisionOfNoteId?: string | null;
  syllabusTopicId?: string | null;
  syllabusMappingStatus?: MappingStatus;
}

export async function insertNote(
  client: SupabaseClient,
  values: NewNoteValues,
): Promise<ApiResult<StudyNote>> {
  const { data, error } = await client
    .from('study_notes')
    .insert({
      user_id: values.userId,
      document_id: values.documentId,
      chapter_id: values.chapterId,
      section_id: values.sectionId,
      kind: values.kind,
      title: values.title,
      body: values.body,
      language: values.language,
      status: values.status,
      generation_source: values.generationSource,
      generation_provider: values.generationProvider ?? null,
      ai_model: values.aiModel ?? null,
      revision_of_note_id: values.revisionOfNoteId ?? null,
      syllabus_topic_id: values.syllabusTopicId ?? null,
      syllabus_mapping_status: values.syllabusTopicId ? 'suggested' : 'unmapped',
    })
    .select(NOTE_COLUMNS)
    .single<NoteRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toStudyNote(data), error: null };
}

export interface NoteRowPatch {
  title?: string;
  body?: string;
  language?: NoteLanguage;
  kind?: NoteKind;
  status?: NoteStatus;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  syllabusTopicId?: string | null;
  syllabusMappingStatus?: MappingStatus;
  generationSource?: GenerationSource;
  generationProvider?: string | null;
  aiModel?: string | null;
}

export async function updateNoteRow(
  client: SupabaseClient,
  userId: string,
  noteId: string,
  patch: NoteRowPatch,
): Promise<ApiResult<StudyNote>> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.body !== undefined) row.body = patch.body;
  if (patch.language !== undefined) row.language = patch.language;
  if (patch.kind !== undefined) row.kind = patch.kind;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.approvedAt !== undefined) row.approved_at = patch.approvedAt;
  if (patch.rejectedAt !== undefined) row.rejected_at = patch.rejectedAt;
  if (patch.syllabusTopicId !== undefined) row.syllabus_topic_id = patch.syllabusTopicId;
  if (patch.syllabusMappingStatus !== undefined) {
    row.syllabus_mapping_status = patch.syllabusMappingStatus;
  }
  if (patch.generationSource !== undefined) row.generation_source = patch.generationSource;
  if (patch.generationProvider !== undefined) row.generation_provider = patch.generationProvider;
  if (patch.aiModel !== undefined) row.ai_model = patch.aiModel;
  if (Object.keys(row).length === 0) {
    return { data: null, error: { code: 'invalid_input', message: 'Nothing to change.' } };
  }

  const { data, error } = await client
    .from('study_notes')
    .update(row)
    .eq('id', noteId)
    .eq('user_id', userId)
    .select(NOTE_COLUMNS)
    .single<NoteRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toStudyNote(data), error: null };
}

export async function deleteNoteRow(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<ApiResult<{ id: string }>> {
  const { error } = await client
    .from('study_notes')
    .delete()
    .eq('id', noteId)
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: { id: noteId }, error: null };
}

export async function listSourcesForNote(
  client: SupabaseClient,
  noteId: string,
): Promise<ApiResult<NoteSource[]>> {
  const { data, error } = await client
    .from('study_note_sources')
    .select(SOURCE_COLUMNS)
    .eq('note_id', noteId)
    .order('page_number', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as SourceRow[] | null)?.map(toSource) ?? [], error: null };
}

export async function listSourcesForNotes(
  client: SupabaseClient,
  noteIds: readonly string[],
): Promise<ApiResult<NoteSource[]>> {
  if (noteIds.length === 0) return { data: [], error: null };
  const { data, error } = await client
    .from('study_note_sources')
    .select(SOURCE_COLUMNS)
    .in('note_id', [...noteIds])
    .order('page_number', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as SourceRow[] | null)?.map(toSource) ?? [], error: null };
}

export interface NoteSourceValues {
  pageNumber: number;
  chapterId: string | null;
  excerpt: string | null;
}

/** Replace the whole source list of a note. Never touches another note. */
export async function replaceNoteSources(
  client: SupabaseClient,
  noteId: string,
  documentId: string | null,
  sources: readonly NoteSourceValues[],
): Promise<ApiResult<NoteSource[]>> {
  const removed = await client.from('study_note_sources').delete().eq('note_id', noteId);
  if (removed.error) return { data: null, error: mapDatabaseError(removed.error) };
  if (sources.length === 0) return { data: [], error: null };

  const rows = sources.map((source) => ({
    note_id: noteId,
    document_id: documentId,
    page_number: source.pageNumber,
    chapter_id: source.chapterId,
    excerpt: source.excerpt,
  }));
  const { data, error } = await client
    .from('study_note_sources')
    .insert(rows)
    .select(SOURCE_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as SourceRow[] | null)?.map(toSource) ?? [], error: null };
}

export async function markNoteReviewed(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<void> {
  await client
    .from('study_notes')
    .update({ last_reviewed_at: new Date().toISOString() })
    .eq('id', noteId)
    .eq('user_id', userId);
}
