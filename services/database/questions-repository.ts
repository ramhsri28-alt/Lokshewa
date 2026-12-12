import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  Question,
  QuestionDifficulty,
  QuestionMappingStatus,
  QuestionOption,
  QuestionReview,
  QuestionReviewAction,
  QuestionSource,
  QuestionStatus,
  QuestionVersionSummary,
} from '../../shared/types/question-bank';
import { mapDatabaseError } from './errors';

/**
 * Question-bank rows.
 *
 * Every query filters on the signed-in user, in addition to row-level security.
 * The answer key is never selected here; it is read through an RPC that checks
 * ownership so it cannot appear in a list response.
 */

const QUESTION_COLUMNS =
  'id, user_id, paper_id, subject_id, chapter_id, topic_id, source_document_id, source_chapter_id, question_type, stem, explanation, difficulty, status, origin, generation_provider, ai_model, duplicate_key, current_version, syllabus_mapping_status, approved_at, rejected_at, archived_at, created_at, updated_at';

const OPTION_COLUMNS = 'id, question_id, position, text';

const SOURCE_COLUMNS =
  'id, question_id, document_id, document_chapter_id, page_number, page_end, excerpt, source_type, verification_status, created_at';

const VERSION_COLUMNS = 'id, question_id, version_number, stem, difficulty, change_note, created_at';

const REVIEW_COLUMNS =
  'id, question_id, reviewer_id, action, reason, validation_summary, created_at';

interface QuestionRow {
  id: string;
  user_id: string;
  paper_id: string;
  subject_id: string | null;
  chapter_id: string | null;
  topic_id: string | null;
  source_document_id: string | null;
  source_chapter_id: string | null;
  question_type: string;
  stem: string;
  explanation: string | null;
  difficulty: string;
  status: string;
  origin: string;
  generation_provider: string | null;
  ai_model: string | null;
  duplicate_key: string;
  current_version: number;
  syllabus_mapping_status: string;
  approved_at: string | null;
  rejected_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

interface OptionRow {
  id: string;
  question_id: string;
  position: number;
  text: string;
}

interface SourceRow {
  id: string;
  question_id: string;
  document_id: string | null;
  document_chapter_id: string | null;
  page_number: number | null;
  page_end: number | null;
  excerpt: string | null;
  source_type: string;
  verification_status: string;
  created_at: string;
}

interface VersionRow {
  id: string;
  question_id: string;
  version_number: number;
  stem: string;
  difficulty: string;
  change_note: string | null;
  created_at: string;
}

interface ReviewRow {
  id: string;
  question_id: string;
  reviewer_id: string;
  action: string;
  reason: string | null;
  validation_summary: unknown;
  created_at: string;
}

export function toQuestion(row: QuestionRow): Question {
  return {
    id: row.id,
    userId: row.user_id,
    paperId: row.paper_id,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topicId: row.topic_id,
    sourceDocumentId: row.source_document_id,
    sourceChapterId: row.source_chapter_id,
    questionType: row.question_type as Question['questionType'],
    stem: row.stem,
    explanation: row.explanation,
    difficulty: row.difficulty as QuestionDifficulty,
    status: row.status as QuestionStatus,
    origin: row.origin as Question['origin'],
    generationProvider: row.generation_provider,
    aiModel: row.ai_model,
    duplicateKey: row.duplicate_key,
    currentVersion: row.current_version,
    syllabusMappingStatus: row.syllabus_mapping_status as QuestionMappingStatus,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toOption(row: OptionRow): QuestionOption {
  return {
    id: row.id,
    questionId: row.question_id,
    position: row.position,
    text: row.text,
  };
}

function toSource(row: SourceRow): QuestionSource {
  return {
    id: row.id,
    questionId: row.question_id,
    documentId: row.document_id,
    documentChapterId: row.document_chapter_id,
    pageNumber: row.page_number,
    pageEnd: row.page_end,
    excerpt: row.excerpt,
    sourceType: row.source_type as QuestionSource['sourceType'],
    verificationStatus: row.verification_status as QuestionSource['verificationStatus'],
    createdAt: row.created_at,
  };
}

function toVersion(row: VersionRow): QuestionVersionSummary {
  return {
    id: row.id,
    questionId: row.question_id,
    versionNumber: row.version_number,
    stem: row.stem,
    difficulty: row.difficulty as QuestionDifficulty,
    changeNote: row.change_note,
    createdAt: row.created_at,
  };
}

function toReview(row: ReviewRow): QuestionReview {
  return {
    id: row.id,
    questionId: row.question_id,
    reviewerId: row.reviewer_id,
    action: row.action as QuestionReviewAction,
    reason: row.reason,
    validationSummary:
      row.validation_summary && typeof row.validation_summary === 'object'
        ? (row.validation_summary as Record<string, unknown>)
        : {},
    createdAt: row.created_at,
  };
}

export async function listQuestions(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<Question[]>> {
  const { data, error } = await client
    .from('questions')
    .select(QUESTION_COLUMNS)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as QuestionRow[] | null)?.map(toQuestion) ?? [], error: null };
}

export async function getQuestionForUser(
  client: SupabaseClient,
  userId: string,
  questionId: string,
): Promise<ApiResult<Question | null>> {
  const { data, error } = await client
    .from('questions')
    .select(QUESTION_COLUMNS)
    .eq('id', questionId)
    .eq('user_id', userId)
    .maybeSingle<QuestionRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toQuestion(data) : null, error: null };
}

export interface NewQuestionValues {
  userId: string;
  paperId: string;
  subjectId: string | null;
  chapterId: string | null;
  topicId: string | null;
  sourceDocumentId: string | null;
  sourceChapterId: string | null;
  questionType: Question['questionType'];
  stem: string;
  explanation: string | null;
  difficulty: QuestionDifficulty;
  status: QuestionStatus;
  origin: Question['origin'];
  generationProvider?: string | null;
  aiModel?: string | null;
  duplicateKey: string;
  syllabusMappingStatus: QuestionMappingStatus;
}

export async function insertQuestion(
  client: SupabaseClient,
  values: NewQuestionValues,
): Promise<ApiResult<Question>> {
  const { data, error } = await client
    .from('questions')
    .insert({
      user_id: values.userId,
      paper_id: values.paperId,
      subject_id: values.subjectId,
      chapter_id: values.chapterId,
      topic_id: values.topicId,
      source_document_id: values.sourceDocumentId,
      source_chapter_id: values.sourceChapterId,
      question_type: values.questionType,
      stem: values.stem,
      explanation: values.explanation,
      difficulty: values.difficulty,
      status: values.status,
      origin: values.origin,
      generation_provider: values.generationProvider ?? null,
      ai_model: values.aiModel ?? null,
      duplicate_key: values.duplicateKey,
      syllabus_mapping_status: values.syllabusMappingStatus,
    })
    .select(QUESTION_COLUMNS)
    .single<QuestionRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toQuestion(data), error: null };
}

export interface QuestionRowPatch {
  paperId?: string;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  sourceDocumentId?: string | null;
  sourceChapterId?: string | null;
  stem?: string;
  explanation?: string | null;
  difficulty?: QuestionDifficulty;
  status?: QuestionStatus;
  duplicateKey?: string;
  syllabusMappingStatus?: QuestionMappingStatus;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  archivedAt?: string | null;
  currentVersion?: number;
}

export async function updateQuestionRow(
  client: SupabaseClient,
  userId: string,
  questionId: string,
  patch: QuestionRowPatch,
): Promise<ApiResult<Question>> {
  const row: Record<string, unknown> = {};
  if (patch.paperId !== undefined) row.paper_id = patch.paperId;
  if (patch.subjectId !== undefined) row.subject_id = patch.subjectId;
  if (patch.chapterId !== undefined) row.chapter_id = patch.chapterId;
  if (patch.topicId !== undefined) row.topic_id = patch.topicId;
  if (patch.sourceDocumentId !== undefined) row.source_document_id = patch.sourceDocumentId;
  if (patch.sourceChapterId !== undefined) row.source_chapter_id = patch.sourceChapterId;
  if (patch.stem !== undefined) row.stem = patch.stem;
  if (patch.explanation !== undefined) row.explanation = patch.explanation;
  if (patch.difficulty !== undefined) row.difficulty = patch.difficulty;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.duplicateKey !== undefined) row.duplicate_key = patch.duplicateKey;
  if (patch.syllabusMappingStatus !== undefined) {
    row.syllabus_mapping_status = patch.syllabusMappingStatus;
  }
  if (patch.approvedAt !== undefined) row.approved_at = patch.approvedAt;
  if (patch.rejectedAt !== undefined) row.rejected_at = patch.rejectedAt;
  if (patch.archivedAt !== undefined) row.archived_at = patch.archivedAt;
  if (patch.currentVersion !== undefined) row.current_version = patch.currentVersion;

  if (Object.keys(row).length === 0) {
    return { data: null, error: { code: 'invalid_input', message: 'Nothing to change.' } };
  }

  const { data, error } = await client
    .from('questions')
    .update(row)
    .eq('id', questionId)
    .eq('user_id', userId)
    .select(QUESTION_COLUMNS)
    .single<QuestionRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toQuestion(data), error: null };
}

export async function deleteQuestionRow(
  client: SupabaseClient,
  userId: string,
  questionId: string,
): Promise<ApiResult<{ id: string }>> {
  const { error } = await client
    .from('questions')
    .delete()
    .eq('id', questionId)
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: { id: questionId }, error: null };
}

export async function listOptions(
  client: SupabaseClient,
  questionId: string,
): Promise<ApiResult<QuestionOption[]>> {
  const { data, error } = await client
    .from('question_options')
    .select(OPTION_COLUMNS)
    .eq('question_id', questionId)
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as OptionRow[] | null)?.map(toOption) ?? [], error: null };
}

export async function listOptionsForQuestions(
  client: SupabaseClient,
  questionIds: readonly string[],
): Promise<ApiResult<Record<string, QuestionOption[]>>> {
  if (questionIds.length === 0) return { data: {}, error: null };
  const { data, error } = await client
    .from('question_options')
    .select(OPTION_COLUMNS)
    .in('question_id', [...questionIds])
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };

  const grouped: Record<string, QuestionOption[]> = {};
  for (const row of (data as OptionRow[] | null) ?? []) {
    const option = toOption(row);
    grouped[option.questionId] = [...(grouped[option.questionId] ?? []), option];
  }
  return { data: grouped, error: null };
}

export async function listSourcesForQuestions(
  client: SupabaseClient,
  questionIds: readonly string[],
): Promise<ApiResult<Record<string, QuestionSource[]>>> {
  if (questionIds.length === 0) return { data: {}, error: null };
  const { data, error } = await client
    .from('question_sources')
    .select(SOURCE_COLUMNS)
    .in('question_id', [...questionIds]);
  if (error) return { data: null, error: mapDatabaseError(error) };

  const grouped: Record<string, QuestionSource[]> = {};
  for (const row of (data as SourceRow[] | null) ?? []) {
    const source = toSource(row);
    grouped[source.questionId] = [...(grouped[source.questionId] ?? []), source];
  }
  return { data: grouped, error: null };
}

export async function replaceOptions(
  client: SupabaseClient,
  questionId: string,
  options: readonly { position: number; text: string }[],
): Promise<ApiResult<QuestionOption[]>> {
  const removed = await client.from('question_options').delete().eq('question_id', questionId);
  if (removed.error) return { data: null, error: mapDatabaseError(removed.error) };
  if (options.length === 0) return { data: [], error: null };

  const { data, error } = await client
    .from('question_options')
    .insert(options.map((option) => ({ question_id: questionId, position: option.position, text: option.text })))
    .select(OPTION_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as OptionRow[] | null)?.map(toOption) ?? [], error: null };
}

export async function listQuestionSources(
  client: SupabaseClient,
  questionId: string,
): Promise<ApiResult<QuestionSource[]>> {
  const { data, error } = await client
    .from('question_sources')
    .select(SOURCE_COLUMNS)
    .eq('question_id', questionId)
    .order('created_at', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as SourceRow[] | null)?.map(toSource) ?? [], error: null };
}

export interface NewQuestionSourceValues {
  documentId: string | null;
  documentChapterId: string | null;
  pageNumber: number | null;
  pageEnd: number | null;
  excerpt: string | null;
  sourceType: QuestionSource['sourceType'];
  verificationStatus?: QuestionSource['verificationStatus'];
}

export async function replaceQuestionSources(
  client: SupabaseClient,
  questionId: string,
  sources: readonly NewQuestionSourceValues[],
): Promise<ApiResult<QuestionSource[]>> {
  const removed = await client.from('question_sources').delete().eq('question_id', questionId);
  if (removed.error) return { data: null, error: mapDatabaseError(removed.error) };
  if (sources.length === 0) return { data: [], error: null };

  const { data, error } = await client
    .from('question_sources')
    .insert(
      sources.map((source) => ({
        question_id: questionId,
        document_id: source.documentId,
        document_chapter_id: source.documentChapterId,
        page_number: source.pageNumber,
        page_end: source.pageEnd,
        excerpt: source.excerpt,
        source_type: source.sourceType,
        verification_status: source.verificationStatus ?? 'unverified',
      })),
    )
    .select(SOURCE_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as SourceRow[] | null)?.map(toSource) ?? [], error: null };
}

export async function listQuestionTags(
  client: SupabaseClient,
  questionId: string,
): Promise<ApiResult<string[]>> {
  const { data, error } = await client
    .from('question_tags')
    .select('tag')
    .eq('question_id', questionId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data ?? []) as { tag: string }[]).map((row) => row.tag).sort(), error: null };
}

export async function listTagsForQuestions(
  client: SupabaseClient,
  questionIds: readonly string[],
): Promise<ApiResult<Record<string, string[]>>> {
  if (questionIds.length === 0) return { data: {}, error: null };
  const { data, error } = await client
    .from('question_tags')
    .select('question_id, tag')
    .in('question_id', [...questionIds]);
  if (error) return { data: null, error: mapDatabaseError(error) };

  const grouped: Record<string, string[]> = {};
  for (const row of (data ?? []) as { question_id: string; tag: string }[]) {
    grouped[row.question_id] = [...(grouped[row.question_id] ?? []), row.tag];
  }
  return { data: grouped, error: null };
}

export async function replaceQuestionTags(
  client: SupabaseClient,
  questionId: string,
  tags: readonly string[],
): Promise<ApiResult<string[]>> {
  const removed = await client.from('question_tags').delete().eq('question_id', questionId);
  if (removed.error) return { data: null, error: mapDatabaseError(removed.error) };
  const unique = [...new Set(tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0))];
  if (unique.length === 0) return { data: [], error: null };

  const { error } = await client
    .from('question_tags')
    .insert(unique.map((tag) => ({ question_id: questionId, tag })));
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: unique.sort(), error: null };
}

export async function listQuestionVersions(
  client: SupabaseClient,
  questionId: string,
): Promise<ApiResult<QuestionVersionSummary[]>> {
  const { data, error } = await client
    .from('question_versions')
    .select(VERSION_COLUMNS)
    .eq('question_id', questionId)
    .order('version_number', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as VersionRow[] | null)?.map(toVersion) ?? [], error: null };
}

export async function listQuestionReviews(
  client: SupabaseClient,
  questionId: string,
): Promise<ApiResult<QuestionReview[]>> {
  const { data, error } = await client
    .from('question_reviews')
    .select(REVIEW_COLUMNS)
    .eq('question_id', questionId)
    .order('created_at', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as ReviewRow[] | null)?.map(toReview) ?? [], error: null };
}

export interface NewReviewValues {
  questionId: string;
  reviewerId: string;
  action: QuestionReviewAction;
  reason: string | null;
  validationSummary: Record<string, unknown>;
}

export async function insertQuestionReview(
  client: SupabaseClient,
  values: NewReviewValues,
): Promise<ApiResult<void>> {
  const { error } = await client.from('question_reviews').insert({
    question_id: values.questionId,
    reviewer_id: values.reviewerId,
    action: values.action,
    reason: values.reason,
    validation_summary: values.validationSummary,
  });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

/** Create the next immutable version through the owner-checked function. */
export async function createQuestionVersion(
  client: SupabaseClient,
  values: {
    questionId: string;
    stem: string;
    explanation: string | null;
    difficulty: QuestionDifficulty;
    optionsSnapshot: { position: number; text: string }[];
    correctPositions: number[];
    changeNote: string | null;
  },
): Promise<ApiResult<number>> {
  const { data, error } = await client.rpc('create_question_version', {
    p_question_id: values.questionId,
    p_stem: values.stem,
    p_explanation: values.explanation,
    p_difficulty: values.difficulty,
    p_options_snapshot: values.optionsSnapshot,
    p_correct_positions: values.correctPositions,
    p_change_note: values.changeNote,
  });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: typeof data === 'number' ? data : Number(data), error: null };
}

/** Correct positions of the current version, for the owner's editor. */
export async function getQuestionKey(
  client: SupabaseClient,
  questionId: string,
): Promise<ApiResult<number[]>> {
  const { data, error } = await client.rpc('get_question_key', { p_question_id: questionId });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: Array.isArray(data) ? (data as number[]) : [], error: null };
}
