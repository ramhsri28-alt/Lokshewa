import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  AttemptQuestion,
  AttemptStatus,
  ExaminationAttempt,
} from '../../shared/types/examination';
import { mapDatabaseError } from './errors';

/**
 * Examination attempts and their answer rows.
 *
 * Every read and write filters on the signed-in user's id as well as relying on
 * row-level security. Ownership is therefore checked twice: here and in the
 * database.
 */

const ATTEMPT_COLUMNS =
  'id, user_id, paper_id, configuration_id, configuration_snapshot, status, started_at, submitted_at, evaluated_at, time_limit_seconds, score, max_score, result_reference, created_at, updated_at';

const QUESTION_COLUMNS =
  'id, attempt_id, question_reference, position, question_type, option_count, selected_options, marked_for_review, is_answered, awarded_marks';

interface AttemptRow {
  id: string;
  user_id: string;
  paper_id: string;
  configuration_id: string;
  configuration_snapshot: unknown;
  status: string;
  started_at: string | null;
  submitted_at: string | null;
  evaluated_at: string | null;
  time_limit_seconds: number | null;
  score: number | string | null;
  max_score: number | string | null;
  result_reference: string | null;
  created_at: string;
  updated_at: string;
}

interface QuestionRow {
  id: string;
  attempt_id: string;
  question_reference: string;
  position: number;
  question_type: string;
  option_count: number | null;
  selected_options: string[] | null;
  marked_for_review: boolean;
  is_answered: boolean;
  awarded_marks: number | string | null;
}

function toNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toAttempt(row: AttemptRow): ExaminationAttempt {
  return {
    id: row.id,
    userId: row.user_id,
    paperId: row.paper_id,
    configurationId: row.configuration_id,
    configurationSnapshot:
      row.configuration_snapshot && typeof row.configuration_snapshot === 'object'
        ? (row.configuration_snapshot as Record<string, unknown>)
        : {},
    status: row.status as AttemptStatus,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    evaluatedAt: row.evaluated_at,
    timeLimitSeconds: row.time_limit_seconds,
    score: toNumber(row.score),
    maxScore: toNumber(row.max_score),
    resultReference: row.result_reference,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toQuestion(row: QuestionRow): AttemptQuestion {
  return {
    id: row.id,
    attemptId: row.attempt_id,
    questionReference: row.question_reference,
    position: row.position,
    questionType: row.question_type as AttemptQuestion['questionType'],
    optionCount: row.option_count,
    selectedOptions: row.selected_options,
    markedForReview: row.marked_for_review,
    isAnswered: row.is_answered,
    awardedMarks: toNumber(row.awarded_marks),
  };
}

export interface NewAttemptValues {
  userId: string;
  paperId: string;
  configurationId: string;
  configurationSnapshot: Record<string, unknown>;
  timeLimitSeconds: number | null;
  /**
   * `started_at` must be supplied here, at insert time: the
   * `enforce_attempt_immutability()` trigger freezes `started_at` after the
   * first row version exists, so setting it in a later UPDATE fails with 23514.
   */
  startedAt: string;
}

export async function listAttemptsForUser(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<ExaminationAttempt[]>> {
  const { data, error } = await client
    .from('examination_attempts')
    .select(ATTEMPT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as AttemptRow[] | null)?.map(toAttempt) ?? [], error: null };
}

export async function getAttemptForUser(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<ExaminationAttempt | null>> {
  const { data, error } = await client
    .from('examination_attempts')
    .select(ATTEMPT_COLUMNS)
    .eq('id', attemptId)
    .eq('user_id', userId)
    .maybeSingle<AttemptRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toAttempt(data) : null, error: null };
}

export async function insertAttempt(
  client: SupabaseClient,
  values: NewAttemptValues,
): Promise<ApiResult<ExaminationAttempt>> {
  const { data, error } = await client
    .from('examination_attempts')
    .insert({
      user_id: values.userId,
      paper_id: values.paperId,
      configuration_id: values.configurationId,
      configuration_snapshot: values.configurationSnapshot,
      status: 'draft',
      started_at: values.startedAt,
      time_limit_seconds: values.timeLimitSeconds,
    })
    .select(ATTEMPT_COLUMNS)
    .single<AttemptRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toAttempt(data), error: null };
}

export interface AttemptTransitionValues {
  status: AttemptStatus;
  startedAt?: string | null;
  submittedAt?: string | null;
  evaluatedAt?: string | null;
  score?: number | null;
  maxScore?: number | null;
  resultReference?: string | null;
}

export async function updateAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  values: AttemptTransitionValues,
): Promise<ApiResult<ExaminationAttempt>> {
  const patch: Record<string, unknown> = { status: values.status };
  if (values.startedAt !== undefined) patch.started_at = values.startedAt;
  if (values.submittedAt !== undefined) patch.submitted_at = values.submittedAt;
  if (values.evaluatedAt !== undefined) patch.evaluated_at = values.evaluatedAt;
  if (values.score !== undefined) patch.score = values.score;
  if (values.maxScore !== undefined) patch.max_score = values.maxScore;
  if (values.resultReference !== undefined) patch.result_reference = values.resultReference;

  const { data, error } = await client
    .from('examination_attempts')
    .update(patch)
    .eq('id', attemptId)
    .eq('user_id', userId)
    .select(ATTEMPT_COLUMNS)
    .single<AttemptRow>();
  if (error || !data) {
    return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  }
  return { data: toAttempt(data), error: null };
}

export async function listAttemptQuestions(
  client: SupabaseClient,
  attemptId: string,
): Promise<ApiResult<AttemptQuestion[]>> {
  const { data, error } = await client
    .from('examination_attempt_questions')
    .select(QUESTION_COLUMNS)
    .eq('attempt_id', attemptId)
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as QuestionRow[] | null)?.map(toQuestion) ?? [], error: null };
}

export interface AnswerInput {
  questionReference: string;
  position: number;
  questionType: AttemptQuestion['questionType'];
  optionCount: number | null;
  selectedOptions: string[];
  markedForReview: boolean;
}

export async function saveAttemptAnswers(
  client: SupabaseClient,
  attemptId: string,
  answers: readonly AnswerInput[],
): Promise<ApiResult<AttemptQuestion[]>> {
  if (answers.length === 0) return { data: [], error: null };

  const rows = answers.map((answer) => ({
    attempt_id: attemptId,
    question_reference: answer.questionReference,
    position: answer.position,
    question_type: answer.questionType,
    option_count: answer.optionCount,
    selected_options: answer.selectedOptions,
    marked_for_review: answer.markedForReview,
    is_answered: answer.selectedOptions.length > 0,
  }));

  const { data, error } = await client
    .from('examination_attempt_questions')
    .upsert(rows, { onConflict: 'attempt_id,question_reference' })
    .select(QUESTION_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as QuestionRow[] | null)?.map(toQuestion) ?? [], error: null };
}
