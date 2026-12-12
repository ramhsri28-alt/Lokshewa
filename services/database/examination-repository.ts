import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  ExaminationConfiguration,
  Paper,
  PaperCode,
  SyllabusVersion,
} from '../../shared/types/examination';
import { mapDatabaseError } from './errors';

/**
 * Read-only access to examination reference data.
 * Row-level security lets every signed-in user read it. Nothing in the app can
 * write it yet: there is no administrator role.
 */

export interface PaperRow {
  id: string;
  examination_id: string;
  code: string;
  name: string;
  position: number;
  status: string;
  created_at: string;
  updated_at: string;
}

const PAPER_COLUMNS = 'id, examination_id, code, name, position, status, created_at, updated_at';

const SYLLABUS_COLUMNS =
  'id, paper_id, version_label, publication_date, effective_date, source_reference, verification_status, approval_status, is_active, superseded_by_version_id, verified_at, approved_at, created_at, updated_at';

const CONFIGURATION_COLUMNS =
  'id, paper_id, syllabus_version_id, version_label, status, is_active, duration_minutes, total_questions, marks_per_question, total_marks, negative_marks_per_wrong_answer, passing_marks, question_selection_rules, randomize_question_order, randomize_option_order, availability, verified_at, approved_at, retired_at, created_at, updated_at';

/** PostgREST can return numeric columns as a number or a string. */
function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toPaper(row: PaperRow): Paper {
  return {
    id: row.id,
    examinationId: row.examination_id,
    code: row.code as PaperCode,
    name: row.name,
    position: row.position,
    status: row.status as Paper['status'],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface SyllabusVersionRow {
  id: string;
  paper_id: string;
  version_label: string;
  publication_date: string | null;
  effective_date: string | null;
  source_reference: string | null;
  verification_status: string;
  approval_status: string;
  is_active: boolean;
  superseded_by_version_id: string | null;
  verified_at: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

function toSyllabusVersion(row: SyllabusVersionRow): SyllabusVersion {
  return {
    id: row.id,
    paperId: row.paper_id,
    versionLabel: row.version_label,
    publicationDate: row.publication_date,
    effectiveDate: row.effective_date,
    sourceReference: row.source_reference,
    verificationStatus: row.verification_status as SyllabusVersion['verificationStatus'],
    approvalStatus: row.approval_status as SyllabusVersion['approvalStatus'],
    isActive: row.is_active,
    supersededByVersionId: row.superseded_by_version_id,
    verifiedAt: row.verified_at,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface ConfigurationRow {
  id: string;
  paper_id: string;
  syllabus_version_id: string | null;
  version_label: string;
  status: string;
  is_active: boolean;
  duration_minutes: number | string | null;
  total_questions: number | string | null;
  marks_per_question: number | string | null;
  total_marks: number | string | null;
  negative_marks_per_wrong_answer: number | string | null;
  passing_marks: number | string | null;
  question_selection_rules: unknown;
  randomize_question_order: boolean;
  randomize_option_order: boolean;
  availability: string;
  verified_at: string | null;
  approved_at: string | null;
  retired_at: string | null;
  created_at: string;
  updated_at: string;
}

function toConfiguration(row: ConfigurationRow): ExaminationConfiguration {
  return {
    id: row.id,
    paperId: row.paper_id,
    syllabusVersionId: row.syllabus_version_id,
    versionLabel: row.version_label,
    status: row.status as ExaminationConfiguration['status'],
    isActive: row.is_active,
    durationMinutes: toNumber(row.duration_minutes),
    totalQuestions: toNumber(row.total_questions),
    marksPerQuestion: toNumber(row.marks_per_question),
    totalMarks: toNumber(row.total_marks),
    negativeMarksPerWrongAnswer: toNumber(row.negative_marks_per_wrong_answer),
    passingMarks: toNumber(row.passing_marks),
    questionSelectionRules: asRecord(row.question_selection_rules),
    randomizeQuestionOrder: row.randomize_question_order,
    randomizeOptionOrder: row.randomize_option_order,
    availability: row.availability as ExaminationConfiguration['availability'],
    verifiedAt: row.verified_at,
    approvedAt: row.approved_at,
    retiredAt: row.retired_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listPapers(client: SupabaseClient): Promise<ApiResult<Paper[]>> {
  const { data, error } = await client
    .from('papers')
    .select(PAPER_COLUMNS)
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as PaperRow[] | null)?.map(toPaper) ?? [], error: null };
}

export async function getPaperByCode(
  client: SupabaseClient,
  code: PaperCode,
): Promise<ApiResult<Paper | null>> {
  const { data, error } = await client
    .from('papers')
    .select(PAPER_COLUMNS)
    .eq('code', code)
    .maybeSingle<PaperRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toPaper(data) : null, error: null };
}

export async function listSyllabusVersions(
  client: SupabaseClient,
): Promise<ApiResult<SyllabusVersion[]>> {
  const { data, error } = await client
    .from('syllabus_versions')
    .select(SYLLABUS_COLUMNS)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return {
    data: (data as SyllabusVersionRow[] | null)?.map(toSyllabusVersion) ?? [],
    error: null,
  };
}

export async function listConfigurations(
  client: SupabaseClient,
): Promise<ApiResult<ExaminationConfiguration[]>> {
  const { data, error } = await client
    .from('examination_configurations')
    .select(CONFIGURATION_COLUMNS)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return {
    data: (data as ConfigurationRow[] | null)?.map(toConfiguration) ?? [],
    error: null,
  };
}

export async function getActiveConfiguration(
  client: SupabaseClient,
  paperId: string,
): Promise<ApiResult<ExaminationConfiguration | null>> {
  const { data, error } = await client
    .from('examination_configurations')
    .select(CONFIGURATION_COLUMNS)
    .eq('paper_id', paperId)
    .eq('is_active', true)
    .maybeSingle<ConfigurationRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toConfiguration(data) : null, error: null };
}

export interface SyllabusTreeTopic {
  id: string;
  title: string;
}

export interface SyllabusTreeChapter {
  id: string;
  title: string;
  topics: SyllabusTreeTopic[];
}

export interface SyllabusTreeSubject {
  id: string;
  title: string;
  paperId: string;
  chapters: SyllabusTreeChapter[];
}

/**
 * The real syllabus structure, for optional question mapping.
 * Empty when no syllabus row exists. Nothing is invented to fill it.
 */
export async function listSyllabusTree(
  client: SupabaseClient,
): Promise<ApiResult<SyllabusTreeSubject[]>> {
  const [subjects, chapters, topics] = await Promise.all([
    client.from('subjects').select('id, title, paper_id, position'),
    client.from('chapters').select('id, title, subject_id, position'),
    client.from('topics').select('id, title, chapter_id, position'),
  ]);
  const error = subjects.error ?? chapters.error ?? topics.error;
  if (error) return { data: null, error: mapDatabaseError(error) };

  const subjectRows = (subjects.data ?? []) as {
    id: string;
    title: string;
    paper_id: string;
    position: number;
  }[];
  const chapterRows = (chapters.data ?? []) as {
    id: string;
    title: string;
    subject_id: string;
    position: number;
  }[];
  const topicRows = (topics.data ?? []) as {
    id: string;
    title: string;
    chapter_id: string;
    position: number;
  }[];

  const sorted = <T extends { position: number }>(rows: T[]): T[] =>
    [...rows].sort((left, right) => left.position - right.position);

  const topicsOfChapter = new Map<string, SyllabusTreeTopic[]>();
  for (const topic of sorted(topicRows)) {
    topicsOfChapter.set(topic.chapter_id, [
      ...(topicsOfChapter.get(topic.chapter_id) ?? []),
      { id: topic.id, title: topic.title },
    ]);
  }

  const chaptersOfSubject = new Map<string, SyllabusTreeChapter[]>();
  for (const chapter of sorted(chapterRows)) {
    chaptersOfSubject.set(chapter.subject_id, [
      ...(chaptersOfSubject.get(chapter.subject_id) ?? []),
      { id: chapter.id, title: chapter.title, topics: topicsOfChapter.get(chapter.id) ?? [] },
    ]);
  }

  return {
    data: sorted(subjectRows).map((subject) => ({
      id: subject.id,
      title: subject.title,
      paperId: subject.paper_id,
      chapters: chaptersOfSubject.get(subject.id) ?? [],
    })),
    error: null,
  };
}

export interface SyllabusNodeCounts {
  subjects: number;
  chapters: number;
  topics: number;
}

/**
 * Count syllabus structure rows per paper.
 * Chapters have no paper id, so they are joined through their subject.
 */
export async function countSyllabusNodesPerPaper(
  client: SupabaseClient,
): Promise<ApiResult<Record<string, SyllabusNodeCounts>>> {
  const subjectsResult = await client.from('subjects').select('id, paper_id');
  if (subjectsResult.error) {
    return { data: null, error: mapDatabaseError(subjectsResult.error) };
  }
  const chaptersResult = await client.from('chapters').select('id, subject_id');
  if (chaptersResult.error) {
    return { data: null, error: mapDatabaseError(chaptersResult.error) };
  }
  const topicsResult = await client.from('topics').select('id, chapter_id');
  if (topicsResult.error) {
    return { data: null, error: mapDatabaseError(topicsResult.error) };
  }

  const subjects = (subjectsResult.data ?? []) as { id: string; paper_id: string }[];
  const chapters = (chaptersResult.data ?? []) as { id: string; subject_id: string }[];
  const topics = (topicsResult.data ?? []) as { id: string; chapter_id: string }[];

  const paperOfSubject = new Map(subjects.map((subject) => [subject.id, subject.paper_id]));
  const paperOfChapter = new Map(
    chapters.map((chapter) => [chapter.id, paperOfSubject.get(chapter.subject_id) ?? null]),
  );

  const counts: Record<string, SyllabusNodeCounts> = {};
  const ensure = (paperId: string): SyllabusNodeCounts => {
    counts[paperId] ??= { subjects: 0, chapters: 0, topics: 0 };
    return counts[paperId];
  };

  for (const subject of subjects) {
    ensure(subject.paper_id).subjects += 1;
  }
  for (const chapter of chapters) {
    const paperId = paperOfChapter.get(chapter.id);
    if (paperId) ensure(paperId).chapters += 1;
  }
  for (const topic of topics) {
    const paperId = paperOfChapter.get(topic.chapter_id);
    if (paperId) ensure(paperId).topics += 1;
  }

  return { data: counts, error: null };
}
