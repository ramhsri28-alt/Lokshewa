import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { MAPPING_STATUSES } from '../../shared/constants/library';
import type {
  Document,
  DocumentChapter,
  DocumentPage,
  DocumentSection,
  DocumentStatus,
  ExtractionMethod,
  MappingStatus,
  PageStatus,
  ProcessingSection,
  SectionStatus,
  StorageUsage,
} from '../../shared/types/library';
import type { PageRange } from '../../modules/notes-intelligence/chunking';
import type { DocumentProgressPatch, ExtractedPage, SectionPatch } from '../../modules/notes-intelligence/pipeline';
import { LIBRARY_LIMITS } from '../../shared/constants/library';
import { mapDatabaseError } from './errors';

/**
 * Document library rows.
 *
 * Every query filters on the signed-in user or on a document the user owns, in
 * addition to row-level security. A child row is never fetched by id alone.
 */

const DOCUMENT_COLUMNS =
  'id, user_id, title, description, original_filename, storage_path, mime_type, source_format, file_size_bytes, page_count, status, progress_percent, pages_processed, pages_total, error_code, error_message, processing_started_at, processing_finished_at, original_deleted_at, syllabus_topic_id, syllabus_mapping_status, created_at, updated_at';

const PAGE_COLUMNS =
  'id, document_id, page_number, text_content, char_count, extraction_method, confidence, needs_review, status, error_code, error_message, section_index, created_at, updated_at';

const SECTION_COLUMNS =
  'id, document_id, section_index, page_start, page_end, status, attempts, error_message, started_at, completed_at';

const CHAPTER_COLUMNS =
  'id, document_id, user_id, title, position, page_start, page_end, origin, status, syllabus_topic_id, syllabus_mapping_status, created_at, updated_at';

const DOCUMENT_SECTION_COLUMNS =
  'id, chapter_id, document_id, title, position, page_start, page_end, created_at, updated_at';

interface DocumentRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  original_filename: string;
  storage_path: string | null;
  mime_type: string;
  source_format: string;
  file_size_bytes: number | string;
  page_count: number | null;
  status: string;
  progress_percent: number;
  pages_processed: number;
  pages_total: number | null;
  error_code: string | null;
  error_message: string | null;
  processing_started_at: string | null;
  processing_finished_at: string | null;
  original_deleted_at: string | null;
  syllabus_topic_id: string | null;
  syllabus_mapping_status: string;
  created_at: string;
  updated_at: string;
}

interface PageRow {
  id: string;
  document_id: string;
  page_number: number;
  text_content: string;
  char_count: number;
  extraction_method: string;
  confidence: number | string | null;
  needs_review: boolean;
  status: string;
  error_code: string | null;
  error_message: string | null;
  section_index: number | null;
  created_at: string;
  updated_at: string;
}

interface SectionRow {
  id: string;
  document_id: string;
  section_index: number;
  page_start: number;
  page_end: number;
  status: string;
  attempts: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
}

interface ChapterRow {
  id: string;
  document_id: string;
  user_id: string;
  title: string;
  position: number;
  page_start: number;
  page_end: number;
  origin: string;
  status: string;
  syllabus_topic_id: string | null;
  syllabus_mapping_status: string;
  created_at: string;
  updated_at: string;
}

interface DocumentSectionRow {
  id: string;
  chapter_id: string;
  document_id: string;
  title: string;
  position: number;
  page_start: number;
  page_end: number;
  created_at: string;
  updated_at: string;
}

function toNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDocument(row: DocumentRow): Document {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    originalFilename: row.original_filename,
    storagePath: row.storage_path,
    mimeType: row.mime_type,
    sourceFormat: row.source_format as Document['sourceFormat'],
    fileSizeBytes: toNumber(row.file_size_bytes) ?? 0,
    pageCount: row.page_count,
    status: row.status as DocumentStatus,
    progressPercent: row.progress_percent,
    pagesProcessed: row.pages_processed,
    pagesTotal: row.pages_total,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    processingStartedAt: row.processing_started_at,
    processingFinishedAt: row.processing_finished_at,
    originalDeletedAt: row.original_deleted_at,
    syllabusTopicId: row.syllabus_topic_id,
    syllabusMappingStatus: row.syllabus_mapping_status as MappingStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPage(row: PageRow): DocumentPage {
  return {
    id: row.id,
    documentId: row.document_id,
    pageNumber: row.page_number,
    textContent: row.text_content,
    charCount: row.char_count,
    extractionMethod: row.extraction_method as ExtractionMethod,
    confidence: toNumber(row.confidence),
    needsReview: row.needs_review,
    status: row.status as PageStatus,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    sectionIndex: row.section_index,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toSection(row: SectionRow): ProcessingSection {
  return {
    id: row.id,
    documentId: row.document_id,
    sectionIndex: row.section_index,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    status: row.status as SectionStatus,
    attempts: row.attempts,
    errorMessage: row.error_message,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

function toChapter(row: ChapterRow): DocumentChapter {
  return {
    id: row.id,
    documentId: row.document_id,
    userId: row.user_id,
    title: row.title,
    position: row.position,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    origin: row.origin as DocumentChapter['origin'],
    status: row.status as DocumentChapter['status'],
    syllabusTopicId: row.syllabus_topic_id,
    syllabusMappingStatus: row.syllabus_mapping_status as MappingStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDocumentSection(row: DocumentSectionRow): DocumentSection {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    documentId: row.document_id,
    title: row.title,
    position: row.position,
    pageStart: row.page_start,
    pageEnd: row.page_end,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---- Documents ------------------------------------------------------------

export async function listDocumentsForUser(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<Document[]>> {
  const { data, error } = await client
    .from('documents')
    .select(DOCUMENT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as DocumentRow[] | null)?.map(toDocument) ?? [], error: null };
}

export async function getDocumentForUser(
  client: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<ApiResult<Document | null>> {
  const { data, error } = await client
    .from('documents')
    .select(DOCUMENT_COLUMNS)
    .eq('id', documentId)
    .eq('user_id', userId)
    .maybeSingle<DocumentRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toDocument(data) : null, error: null };
}

export interface NewDocumentValues {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  originalFilename: string;
  storagePath: string;
  mimeType: string;
  sourceFormat: Document['sourceFormat'];
  fileSizeBytes: number;
}

export async function insertDocument(
  client: SupabaseClient,
  values: NewDocumentValues,
): Promise<ApiResult<Document>> {
  const { data, error } = await client
    .from('documents')
    .insert({
      id: values.id,
      user_id: values.userId,
      title: values.title,
      description: values.description,
      original_filename: values.originalFilename,
      storage_path: values.storagePath,
      mime_type: values.mimeType,
      source_format: values.sourceFormat,
      file_size_bytes: values.fileSizeBytes,
      status: 'uploaded',
    })
    .select(DOCUMENT_COLUMNS)
    .single<DocumentRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toDocument(data), error: null };
}

export interface DocumentRowPatch extends DocumentProgressPatch {
  title?: string;
  description?: string | null;
  storagePath?: string | null;
  originalDeletedAt?: string | null;
  syllabusTopicId?: string | null;
  syllabusMappingStatus?: MappingStatus;
}

function documentPatchToRow(patch: DocumentRowPatch): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.pageCount !== undefined) row.page_count = patch.pageCount;
  if (patch.pagesTotal !== undefined) row.pages_total = patch.pagesTotal;
  if (patch.pagesProcessed !== undefined) row.pages_processed = patch.pagesProcessed;
  if (patch.progressPercent !== undefined) row.progress_percent = patch.progressPercent;
  if (patch.errorCode !== undefined) row.error_code = patch.errorCode;
  if (patch.errorMessage !== undefined) row.error_message = patch.errorMessage;
  if (patch.processingStartedAt !== undefined) row.processing_started_at = patch.processingStartedAt;
  if (patch.processingFinishedAt !== undefined) row.processing_finished_at = patch.processingFinishedAt;
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.storagePath !== undefined) row.storage_path = patch.storagePath;
  if (patch.originalDeletedAt !== undefined) row.original_deleted_at = patch.originalDeletedAt;
  if (patch.syllabusTopicId !== undefined) row.syllabus_topic_id = patch.syllabusTopicId;
  if (patch.syllabusMappingStatus !== undefined) {
    row.syllabus_mapping_status = patch.syllabusMappingStatus;
  }
  return row;
}

export async function updateDocumentRow(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  patch: DocumentRowPatch,
): Promise<ApiResult<Document>> {
  const row = documentPatchToRow(patch);
  if (Object.keys(row).length === 0) {
    const current = await getDocumentForUser(client, userId, documentId);
    if (current.error) return { data: null, error: current.error };
    if (!current.data) {
      return { data: null, error: { code: 'not_found', message: 'That document was not found.' } };
    }
    return { data: current.data, error: null };
  }

  const { data, error } = await client
    .from('documents')
    .update(row)
    .eq('id', documentId)
    .eq('user_id', userId)
    .select(DOCUMENT_COLUMNS)
    .single<DocumentRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toDocument(data), error: null };
}

export async function deleteDocumentRow(
  client: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<ApiResult<{ id: string }>> {
  const { error } = await client
    .from('documents')
    .delete()
    .eq('id', documentId)
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: { id: documentId }, error: null };
}

export async function documentStorageUsage(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<StorageUsage>> {
  const { data, error } = await client
    .from('documents')
    .select('id, file_size_bytes, storage_path')
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };

  const rows = (data ?? []) as { file_size_bytes: number | string; storage_path: string | null }[];
  const live = rows.filter((row) => row.storage_path !== null);
  return {
    data: {
      originalFileCount: live.length,
      originalBytes: live.reduce((total, row) => total + (toNumber(row.file_size_bytes) ?? 0), 0),
      quotaBytes: LIBRARY_LIMITS.storageQuotaBytes,
    },
    error: null,
  };
}

// ---- Pages ----------------------------------------------------------------

export async function listPages(
  client: SupabaseClient,
  documentId: string,
): Promise<ApiResult<DocumentPage[]>> {
  const { data, error } = await client
    .from('document_pages')
    .select(PAGE_COLUMNS)
    .eq('document_id', documentId)
    .order('page_number', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as PageRow[] | null)?.map(toPage) ?? [], error: null };
}

export async function getPage(
  client: SupabaseClient,
  documentId: string,
  pageNumber: number,
): Promise<ApiResult<DocumentPage | null>> {
  const { data, error } = await client
    .from('document_pages')
    .select(PAGE_COLUMNS)
    .eq('document_id', documentId)
    .eq('page_number', pageNumber)
    .maybeSingle<PageRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toPage(data) : null, error: null };
}

export async function upsertPages(
  client: SupabaseClient,
  documentId: string,
  pages: readonly ExtractedPage[],
): Promise<ApiResult<DocumentPage[]>> {
  if (pages.length === 0) return { data: [], error: null };
  const rows = pages.map((page) => ({
    document_id: documentId,
    page_number: page.pageNumber,
    text_content: page.textContent,
    char_count: page.charCount,
    extraction_method: page.extractionMethod,
    confidence: page.confidence,
    needs_review: page.needsReview,
    status: page.status,
    error_code: page.errorCode,
    error_message: page.errorMessage,
    section_index: page.sectionIndex,
  }));
  const { data, error } = await client
    .from('document_pages')
    .upsert(rows, { onConflict: 'document_id,page_number' })
    .select(PAGE_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as PageRow[] | null)?.map(toPage) ?? [], error: null };
}

export async function saveCorrectedPage(
  client: SupabaseClient,
  documentId: string,
  pageNumber: number,
  textContent: string,
): Promise<ApiResult<DocumentPage>> {
  const { data, error } = await client
    .from('document_pages')
    .update({
      text_content: textContent,
      char_count: textContent.length,
      extraction_method: 'manual',
      confidence: null,
      needs_review: false,
      status: 'extracted',
      error_code: null,
      error_message: null,
    })
    .eq('document_id', documentId)
    .eq('page_number', pageNumber)
    .select(PAGE_COLUMNS)
    .single<PageRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toPage(data), error: null };
}

// ---- Processing sections --------------------------------------------------

export async function listProcessingSections(
  client: SupabaseClient,
  documentId: string,
): Promise<ApiResult<ProcessingSection[]>> {
  const { data, error } = await client
    .from('document_processing_sections')
    .select(SECTION_COLUMNS)
    .eq('document_id', documentId)
    .order('section_index', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as SectionRow[] | null)?.map(toSection) ?? [], error: null };
}

/** Insert missing sections. An existing section is left untouched. */
export async function insertProcessingSections(
  client: SupabaseClient,
  documentId: string,
  ranges: readonly PageRange[],
): Promise<ApiResult<void>> {
  if (ranges.length === 0) return { data: undefined, error: null };
  const rows = ranges.map((range) => ({
    document_id: documentId,
    section_index: range.index,
    page_start: range.pageStart,
    page_end: range.pageEnd,
    status: 'pending',
  }));
  const { error } = await client
    .from('document_processing_sections')
    .upsert(rows, { onConflict: 'document_id,section_index', ignoreDuplicates: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export async function updateProcessingSection(
  client: SupabaseClient,
  documentId: string,
  sectionIndex: number,
  patch: SectionPatch,
): Promise<ApiResult<void>> {
  const row: Record<string, unknown> = { status: patch.status };
  if (patch.errorCode !== undefined) row.error_code = patch.errorCode;
  if (patch.errorMessage !== undefined) row.error_message = patch.errorMessage;
  if (patch.startedAt !== undefined) row.started_at = patch.startedAt;
  if (patch.completedAt !== undefined) row.completed_at = patch.completedAt;

  if (patch.attemptsIncrement) {
    const current = await client
      .from('document_processing_sections')
      .select('attempts')
      .eq('document_id', documentId)
      .eq('section_index', sectionIndex)
      .maybeSingle<{ attempts: number }>();
    if (current.error) return { data: null, error: mapDatabaseError(current.error) };
    row.attempts = (current.data?.attempts ?? 0) + patch.attemptsIncrement;
  }

  const { error } = await client
    .from('document_processing_sections')
    .update(row)
    .eq('document_id', documentId)
    .eq('section_index', sectionIndex);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

// ---- Chapters -------------------------------------------------------------

export async function listChapters(
  client: SupabaseClient,
  documentId: string,
): Promise<ApiResult<DocumentChapter[]>> {
  const { data, error } = await client
    .from('document_chapters')
    .select(CHAPTER_COLUMNS)
    .eq('document_id', documentId)
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as ChapterRow[] | null)?.map(toChapter) ?? [], error: null };
}

export async function getChapterForUser(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
): Promise<ApiResult<DocumentChapter | null>> {
  const { data, error } = await client
    .from('document_chapters')
    .select(CHAPTER_COLUMNS)
    .eq('id', chapterId)
    .eq('user_id', userId)
    .maybeSingle<ChapterRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toChapter(data) : null, error: null };
}

export interface NewChapterValues {
  documentId: string;
  userId: string;
  title: string;
  position: number;
  pageStart: number;
  pageEnd: number;
  origin: DocumentChapter['origin'];
  status: DocumentChapter['status'];
  syllabusTopicId?: string | null;
}

export async function insertChapter(
  client: SupabaseClient,
  values: NewChapterValues,
): Promise<ApiResult<DocumentChapter>> {
  const { data, error } = await client
    .from('document_chapters')
    .insert({
      document_id: values.documentId,
      user_id: values.userId,
      title: values.title,
      position: values.position,
      page_start: values.pageStart,
      page_end: values.pageEnd,
      origin: values.origin,
      status: values.status,
      syllabus_topic_id: values.syllabusTopicId ?? null,
      syllabus_mapping_status: values.syllabusTopicId ? 'suggested' : 'unmapped',
    })
    .select(CHAPTER_COLUMNS)
    .single<ChapterRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toChapter(data), error: null };
}

export interface ChapterRowPatch {
  title?: string;
  pageStart?: number;
  pageEnd?: number;
  status?: DocumentChapter['status'];
  syllabusTopicId?: string | null;
  syllabusMappingStatus?: MappingStatus;
}

export async function updateChapterRow(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
  patch: ChapterRowPatch,
): Promise<ApiResult<DocumentChapter>> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.pageStart !== undefined) row.page_start = patch.pageStart;
  if (patch.pageEnd !== undefined) row.page_end = patch.pageEnd;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.syllabusTopicId !== undefined) row.syllabus_topic_id = patch.syllabusTopicId;
  if (patch.syllabusMappingStatus !== undefined) {
    row.syllabus_mapping_status = patch.syllabusMappingStatus;
  }
  if (Object.keys(row).length === 0) {
    return { data: null, error: { code: 'invalid_input', message: 'Nothing to change.' } };
  }
  const { data, error } = await client
    .from('document_chapters')
    .update(row)
    .eq('id', chapterId)
    .eq('user_id', userId)
    .select(CHAPTER_COLUMNS)
    .single<ChapterRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toChapter(data), error: null };
}

export async function deleteChapterRow(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
): Promise<ApiResult<{ id: string }>> {
  const { error } = await client
    .from('document_chapters')
    .delete()
    .eq('id', chapterId)
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: { id: chapterId }, error: null };
}

// ---- Sections of a chapter ------------------------------------------------

export async function listDocumentSections(
  client: SupabaseClient,
  documentId: string,
): Promise<ApiResult<DocumentSection[]>> {
  const { data, error } = await client
    .from('document_sections')
    .select(DOCUMENT_SECTION_COLUMNS)
    .eq('document_id', documentId)
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as DocumentSectionRow[] | null)?.map(toDocumentSection) ?? [], error: null };
}

export interface NewDocumentSectionValues {
  chapterId: string;
  documentId: string;
  title: string;
  position: number;
  pageStart: number;
  pageEnd: number;
}

export async function insertDocumentSection(
  client: SupabaseClient,
  values: NewDocumentSectionValues,
): Promise<ApiResult<DocumentSection>> {
  const { data, error } = await client
    .from('document_sections')
    .insert({
      chapter_id: values.chapterId,
      document_id: values.documentId,
      title: values.title,
      position: values.position,
      page_start: values.pageStart,
      page_end: values.pageEnd,
    })
    .select(DOCUMENT_SECTION_COLUMNS)
    .single<DocumentSectionRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toDocumentSection(data), error: null };
}

export async function updateDocumentSectionRow(
  client: SupabaseClient,
  chapterIds: readonly string[],
  sectionId: string,
  patch: { title?: string; pageStart?: number; pageEnd?: number; position?: number },
): Promise<ApiResult<DocumentSection>> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.pageStart !== undefined) row.page_start = patch.pageStart;
  if (patch.pageEnd !== undefined) row.page_end = patch.pageEnd;
  if (patch.position !== undefined) row.position = patch.position;
  if (Object.keys(row).length === 0) {
    return { data: null, error: { code: 'invalid_input', message: 'Nothing to change.' } };
  }
  const { data, error } = await client
    .from('document_sections')
    .update(row)
    .eq('id', sectionId)
    .in('chapter_id', [...chapterIds])
    .select(DOCUMENT_SECTION_COLUMNS)
    .single<DocumentSectionRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toDocumentSection(data), error: null };
}

export async function deleteDocumentSectionRow(
  client: SupabaseClient,
  chapterIds: readonly string[],
  sectionId: string,
): Promise<ApiResult<{ id: string }>> {
  const { error } = await client
    .from('document_sections')
    .delete()
    .eq('id', sectionId)
    .in('chapter_id', [...chapterIds]);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: { id: sectionId }, error: null };
}

// ---- Optional syllabus mapping -------------------------------------------

export interface MappingTopicOption {
  id: string;
  title: string;
  chapterTitle: string;
  subjectTitle: string;
  paperId: string;
}

/**
 * Topics a user may map to. Empty until verified syllabus data exists, and
 * mapping is never required. Only rows the syllabus tables already hold are
 * offered; nothing is invented here.
 */
export async function listMappingTopicOptions(
  client: SupabaseClient,
): Promise<ApiResult<MappingTopicOption[]>> {
  const subjects = await client.from('subjects').select('id, title, paper_id');
  if (subjects.error) return { data: null, error: mapDatabaseError(subjects.error) };
  const chapters = await client.from('chapters').select('id, title, subject_id');
  if (chapters.error) return { data: null, error: mapDatabaseError(chapters.error) };
  const topics = await client.from('topics').select('id, title, chapter_id');
  if (topics.error) return { data: null, error: mapDatabaseError(topics.error) };

  const subjectRows = (subjects.data ?? []) as { id: string; title: string; paper_id: string }[];
  const chapterRows = (chapters.data ?? []) as { id: string; title: string; subject_id: string }[];
  const topicRows = (topics.data ?? []) as { id: string; title: string; chapter_id: string }[];

  const subjectById = new Map(subjectRows.map((subject) => [subject.id, subject]));
  const chapterById = new Map(chapterRows.map((chapter) => [chapter.id, chapter]));

  return {
    data: topicRows.flatMap((topic) => {
      const chapter = chapterById.get(topic.chapter_id);
      const subject = chapter ? subjectById.get(chapter.subject_id) : undefined;
      if (!chapter || !subject) return [];
      return [
        {
          id: topic.id,
          title: topic.title,
          chapterTitle: chapter.title,
          subjectTitle: subject.title,
          paperId: subject.paper_id,
        },
      ];
    }),
    error: null,
  };
}

export function isMappingStatus(value: string): value is MappingStatus {
  return (MAPPING_STATUSES as readonly string[]).includes(value);
}
