import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type { AttemptStatus } from '../../shared/types/examination';
import type {
  AttemptQuestionSnapshot,
  PracticeAttempt,
  PracticeAttemptQuestion,
  PracticeMode,
  PracticeResultRow,
} from '../../shared/types/question-bank';
import { mapDatabaseError } from './errors';

/**
 * Practice attempts.
 *
 * Practice reuses the existing `examination_attempts` table and its immutable
 * lifecycle. This repository only adds the mode, the frozen rules and the
 * per-question snapshot. The answer key is read through two functions that check
 * ownership and attempt state, never by a select.
 */

const ATTEMPT_COLUMNS =
  'id, user_id, paper_id, configuration_id, configuration_snapshot, status, started_at, submitted_at, evaluated_at, time_limit_seconds, score, max_score, result_reference, created_at, updated_at, mode, correct_count, wrong_count, unanswered_count, negative_marks, duration_seconds';

const QUESTION_COLUMNS =
  'id, attempt_id, question_id, question_reference, position, question_type, option_count, selected_options, marked_for_review, is_answered, question_version_id, question_version_number, question_snapshot';

interface AttemptRow {
  id: string;
  user_id: string;
  paper_id: string;
  configuration_id: string | null;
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
  mode: string;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  negative_marks: number | string;
  duration_seconds: number | null;
}

interface AttemptQuestionRow {
  id: string;
  attempt_id: string;
  question_id: string | null;
  question_reference: string;
  position: number;
  question_type: string;
  option_count: number | null;
  selected_options: string[] | null;
  marked_for_review: boolean;
  is_answered: boolean;
  question_version_id: string | null;
  question_version_number: number | null;
  question_snapshot: unknown;
}

interface ResultRow {
  id: string;
  attempt_id: string;
  question_reference: string;
  question_id: string | null;
  question_version_id: string | null;
  answered: boolean;
  is_correct: boolean;
  selected_options: string[] | null;
  correct_positions: number[] | null;
  awarded_marks: number | string;
  created_at: string;
}

function toNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toSnapshot(value: unknown): AttemptQuestionSnapshot {
  const record = asRecord(value);
  const options = Array.isArray(record.options)
    ? (record.options as { position?: unknown; text?: unknown }[])
        .filter((option) => typeof option.text === 'string')
        .map((option, index) => ({
          position: typeof option.position === 'number' ? option.position : index + 1,
          text: option.text as string,
        }))
    : [];
  return {
    stem: typeof record.stem === 'string' ? record.stem : '',
    explanation: typeof record.explanation === 'string' ? record.explanation : null,
    difficulty: typeof record.difficulty === 'string' ? record.difficulty : undefined,
    options,
  };
}

export function toPracticeAttempt(row: AttemptRow): PracticeAttempt {
  return {
    id: row.id,
    userId: row.user_id,
    paperId: row.paper_id,
    configurationId: row.configuration_id ?? '',
    configurationSnapshot: asRecord(row.configuration_snapshot),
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
    mode: row.mode as PracticeMode,
    correctCount: row.correct_count,
    wrongCount: row.wrong_count,
    unansweredCount: row.unanswered_count,
    negativeMarks: toNumber(row.negative_marks) ?? 0,
    durationSeconds: row.duration_seconds,
  };
}

function toAttemptQuestion(row: AttemptQuestionRow): PracticeAttemptQuestion {
  return {
    id: row.id,
    attemptId: row.attempt_id,
    questionId: row.question_id,
    questionReference: row.question_reference,
    questionVersionId: row.question_version_id,
    position: row.position,
    questionType: row.question_type,
    optionCount: row.option_count,
    selectedOptions: row.selected_options,
    markedForReview: row.marked_for_review,
    isAnswered: row.is_answered,
    snapshot: toSnapshot(row.question_snapshot),
  };
}

export interface NewPracticeAttemptValues {
  userId: string;
  paperId: string;
  configurationId: string | null;
  mode: PracticeMode;
  snapshot: Record<string, unknown>;
  timeLimitSeconds: number | null;
  /**
   * `started_at` must be supplied here, at insert time: the
   * `enforce_attempt_immutability()` trigger freezes `started_at` after the
   * first row version exists, so setting it in a later UPDATE fails with 23514.
   */
  startedAt: string;
}

export async function insertPracticeAttempt(
  client: SupabaseClient,
  values: NewPracticeAttemptValues,
): Promise<ApiResult<PracticeAttempt>> {
  const { data, error } = await client
    .from('examination_attempts')
    .insert({
      user_id: values.userId,
      paper_id: values.paperId,
      configuration_id: values.configurationId,
      mode: values.mode,
      configuration_snapshot: values.snapshot,
      status: 'draft',
      started_at: values.startedAt,
      time_limit_seconds: values.timeLimitSeconds,
    })
    .select(ATTEMPT_COLUMNS)
    .single<AttemptRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toPracticeAttempt(data), error: null };
}

export async function listPracticeAttemptsForUser(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<PracticeAttempt[]>> {
  const { data, error } = await client
    .from('examination_attempts')
    .select(ATTEMPT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as AttemptRow[] | null)?.map(toPracticeAttempt) ?? [], error: null };
}

export async function getPracticeAttemptForUser(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<PracticeAttempt | null>> {
  const { data, error } = await client
    .from('examination_attempts')
    .select(ATTEMPT_COLUMNS)
    .eq('id', attemptId)
    .eq('user_id', userId)
    .maybeSingle<AttemptRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toPracticeAttempt(data) : null, error: null };
}

export interface PracticeAttemptPatch {
  status?: AttemptStatus;
  startedAt?: string | null;
  submittedAt?: string | null;
  evaluatedAt?: string | null;
  score?: number | null;
  maxScore?: number | null;
  correctCount?: number;
  wrongCount?: number;
  unansweredCount?: number;
  negativeMarks?: number;
  durationSeconds?: number | null;
}

export async function updatePracticeAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  patch: PracticeAttemptPatch,
): Promise<ApiResult<PracticeAttempt>> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.startedAt !== undefined) row.started_at = patch.startedAt;
  if (patch.submittedAt !== undefined) row.submitted_at = patch.submittedAt;
  if (patch.evaluatedAt !== undefined) row.evaluated_at = patch.evaluatedAt;
  if (patch.score !== undefined) row.score = patch.score;
  if (patch.maxScore !== undefined) row.max_score = patch.maxScore;
  if (patch.correctCount !== undefined) row.correct_count = patch.correctCount;
  if (patch.wrongCount !== undefined) row.wrong_count = patch.wrongCount;
  if (patch.unansweredCount !== undefined) row.unanswered_count = patch.unansweredCount;
  if (patch.negativeMarks !== undefined) row.negative_marks = patch.negativeMarks;
  if (patch.durationSeconds !== undefined) row.duration_seconds = patch.durationSeconds;

  const { data, error } = await client
    .from('examination_attempts')
    .update(row)
    .eq('id', attemptId)
    .eq('user_id', userId)
    .select(ATTEMPT_COLUMNS)
    .single<AttemptRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toPracticeAttempt(data), error: null };
}

export interface NewAttemptQuestionValues {
  questionReference: string;
  questionId: string;
  questionVersionId: string;
  questionVersionNumber: number;
  position: number;
  questionType: string;
  optionCount: number;
  snapshot: AttemptQuestionSnapshot;
}

export async function insertAttemptQuestions(
  client: SupabaseClient,
  attemptId: string,
  questions: readonly NewAttemptQuestionValues[],
): Promise<ApiResult<void>> {
  if (questions.length === 0) return { data: undefined, error: null };
  const { error } = await client.from('examination_attempt_questions').insert(
    questions.map((question) => ({
      attempt_id: attemptId,
      question_id: question.questionId,
      question_reference: question.questionReference,
      question_version_id: question.questionVersionId,
      question_version_number: question.questionVersionNumber,
      position: question.position,
      question_type: question.questionType,
      option_count: question.optionCount,
      question_snapshot: question.snapshot,
      selected_options: [],
      is_answered: false,
    })),
  );
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export async function listAttemptQuestions(
  client: SupabaseClient,
  attemptId: string,
): Promise<ApiResult<PracticeAttemptQuestion[]>> {
  const { data, error } = await client
    .from('examination_attempt_questions')
    .select(QUESTION_COLUMNS)
    .eq('attempt_id', attemptId)
    .order('position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: (data as AttemptQuestionRow[] | null)?.map(toAttemptQuestion) ?? [], error: null };
}

export interface AnswerSaveValues {
  questionReference: string;
  position: number;
  selectedOptions: string[];
  markedForReview: boolean;
}

export async function saveAttemptAnswer(
  client: SupabaseClient,
  attemptId: string,
  answer: AnswerSaveValues,
): Promise<ApiResult<void>> {
  const { error } = await client
    .from('examination_attempt_questions')
    .update({
      selected_options: answer.selectedOptions,
      marked_for_review: answer.markedForReview,
      is_answered: answer.selectedOptions.length > 0,
    })
    .eq('attempt_id', attemptId)
    .eq('question_reference', answer.questionReference)
    .eq('position', answer.position);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export interface GradedRow {
  questionReference: string;
  answered: boolean;
  isCorrect: boolean;
  correctPositions: number[];
}

/** Grade a submitted attempt against its frozen question versions. */
export async function gradeAttempt(
  client: SupabaseClient,
  attemptId: string,
): Promise<ApiResult<GradedRow[]>> {
  const { data, error } = await client.rpc('grade_practice_attempt', { p_attempt_id: attemptId });
  if (error) return { data: null, error: mapDatabaseError(error) };

  const rows = (data ?? []) as {
    question_reference: string;
    answered: boolean;
    is_correct: boolean;
    correct_positions: number[] | null;
  }[];
  return {
    data: rows.map((row) => ({
      questionReference: row.question_reference,
      answered: row.answered,
      isCorrect: row.is_correct,
      correctPositions: row.correct_positions ?? [],
    })),
    error: null,
  };
}

/** Topic practice only: correctness of one answered question. */
export async function checkPracticeAnswer(
  client: SupabaseClient,
  attemptId: string,
  questionReference: string,
): Promise<ApiResult<{ answered: boolean; isCorrect: boolean; correctPositions: number[] }>> {
  const { data, error } = await client.rpc('check_practice_answer', {
    p_attempt_id: attemptId,
    p_question_reference: questionReference,
  });
  if (error) return { data: null, error: mapDatabaseError(error) };

  const rows = (data ?? []) as {
    answered: boolean;
    is_correct: boolean;
    correct_positions: number[] | null;
  }[];
  const row = rows[0];
  if (!row) {
    return {
      data: null,
      error: { code: 'invalid_input', message: 'That question is not part of this attempt.' },
    };
  }
  return {
    data: {
      answered: row.answered,
      isCorrect: row.is_correct,
      correctPositions: row.correct_positions ?? [],
    },
    error: null,
  };
}

export interface NewResultValues {
  questionReference: string;
  questionId: string | null;
  questionVersionId: string | null;
  answered: boolean;
  isCorrect: boolean;
  selectedOptions: string[];
  correctPositions: number[];
  awardedMarks: number;
}

export async function insertPracticeResults(
  client: SupabaseClient,
  attemptId: string,
  results: readonly NewResultValues[],
): Promise<ApiResult<void>> {
  if (results.length === 0) return { data: undefined, error: null };
  const { error } = await client.from('practice_attempt_results').insert(
    results.map((result) => ({
      attempt_id: attemptId,
      question_reference: result.questionReference,
      question_id: result.questionId,
      question_version_id: result.questionVersionId,
      answered: result.answered,
      is_correct: result.isCorrect,
      selected_options: result.selectedOptions,
      correct_positions: result.correctPositions,
      awarded_marks: result.awardedMarks,
    })),
  );
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: undefined, error: null };
}

export async function listPracticeResults(
  client: SupabaseClient,
  attemptId: string,
): Promise<ApiResult<PracticeResultRow[]>> {
  const { data, error } = await client
    .from('practice_attempt_results')
    .select(
      'id, attempt_id, question_reference, question_id, question_version_id, answered, is_correct, selected_options, correct_positions, awarded_marks',
    )
    .eq('attempt_id', attemptId);
  if (error) return { data: null, error: mapDatabaseError(error) };

  return {
    data: ((data ?? []) as ResultRow[]).map((row) => ({
      questionReference: row.question_reference,
      questionId: row.question_id,
      answered: row.answered,
      isCorrect: row.is_correct,
      selectedOptions: row.selected_options ?? [],
      correctPositions: row.correct_positions ?? [],
      awardedMarks: toNumber(row.awarded_marks) ?? 0,
    })),
    error: null,
  };
}

export interface AttemptQuestionVersion {
  id: string;
  explanation: string | null;
  options: { position: number; text: string }[];
}

/**
 * Explanations of the exact versions an attempt froze. Used only after
 * submission, so no explanation reaches the browser during a test.
 */
export async function listVersionExplanations(
  client: SupabaseClient,
  versionIds: readonly string[],
): Promise<ApiResult<Record<string, AttemptQuestionVersion>>> {
  if (versionIds.length === 0) return { data: {}, error: null };
  const { data, error } = await client
    .from('question_versions')
    .select('id, explanation, options_snapshot')
    .in('id', [...versionIds]);
  if (error) return { data: null, error: mapDatabaseError(error) };

  const rows = (data ?? []) as {
    id: string;
    explanation: string | null;
    options_snapshot: { position?: number; text?: string }[] | null;
  }[];
  const versions: Record<string, AttemptQuestionVersion> = {};
  for (const row of rows) {
    versions[row.id] = {
      id: row.id,
      explanation: row.explanation,
      options: (row.options_snapshot ?? [])
        .filter((option) => typeof option.text === 'string')
        .map((option, index) => ({
          position: option.position ?? index + 1,
          text: option.text as string,
        })),
    };
  }
  return { data: versions, error: null };
}
