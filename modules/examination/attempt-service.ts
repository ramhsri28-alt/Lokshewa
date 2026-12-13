import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import type {
  AttemptQuestion,
  ExaminationAttempt,
  ExaminationConfiguration,
  PaperCode,
} from '../../shared/types/examination';
import type { AttemptAnswerInput } from '../../shared/schemas/examination';
import {
  getAttemptForUser,
  insertAttempt,
  listAttemptQuestions,
  saveAttemptAnswers,
  updateAttempt,
} from '../../services/database/attempts-repository';
import {
  getActiveConfiguration,
  getPaperByCode,
} from '../../services/database/examination-repository';
import { ATTEMPT_TRANSITIONS, canTransitionAttempt, isAttemptMutable, timeLimitSeconds } from './attempts';
import { canStartAttempt } from './configuration';

/**
 * Attempt orchestration.
 *
 * The rules live in `attempts.ts` and `configuration.ts`. This file only puts
 * a rule and a query together. Ownership is always checked, even though
 * row-level security also enforces it.
 */

function fail<T>(code: ApiError['code'], message: string): ApiResult<T> {
  return { data: null, error: { code, message } };
}

export function buildConfigurationSnapshot(
  configuration: ExaminationConfiguration,
  capturedAt: string = new Date().toISOString(),
): Record<string, unknown> {
  return {
    configurationId: configuration.id,
    versionLabel: configuration.versionLabel,
    durationMinutes: configuration.durationMinutes,
    totalQuestions: configuration.totalQuestions,
    marksPerQuestion: configuration.marksPerQuestion,
    totalMarks: configuration.totalMarks,
    negativeMarksPerWrongAnswer: configuration.negativeMarksPerWrongAnswer,
    passingMarks: configuration.passingMarks,
    randomizeQuestionOrder: configuration.randomizeQuestionOrder,
    randomizeOptionOrder: configuration.randomizeOptionOrder,
    questionSelectionRules: configuration.questionSelectionRules,
    capturedAt,
  };
}

export interface AttemptWithQuestions {
  attempt: ExaminationAttempt;
  questions: AttemptQuestion[];
}

export async function createAttempt(
  client: SupabaseClient,
  userId: string,
  paperCode: PaperCode,
): Promise<ApiResult<ExaminationAttempt>> {
  const paper = await getPaperByCode(client, paperCode);
  if (paper.error) return { data: null, error: paper.error };
  if (!paper.data) return fail('not_found', 'That paper does not exist.');

  const configuration = await getActiveConfiguration(client, paper.data.id);
  if (configuration.error) return { data: null, error: configuration.error };
  if (!configuration.data) {
    return fail(
      'examination_not_ready',
      'This paper has no active examination configuration. An attempt cannot start yet.',
    );
  }
  if (!canStartAttempt(configuration.data)) {
    return fail(
      'examination_not_ready',
      'This paper is not open for an attempt. Its configuration is not approved and active.',
    );
  }

  return insertAttempt(client, {
    userId,
    paperId: paper.data.id,
    configurationId: configuration.data.id,
    configurationSnapshot: buildConfigurationSnapshot(configuration.data),
    timeLimitSeconds: timeLimitSeconds(configuration.data.durationMinutes),
    // Set at insert: the immutability trigger freezes started_at afterwards.
    startedAt: new Date().toISOString(),
  });
}

export async function loadAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<AttemptWithQuestions>> {
  const attempt = await getAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');

  const questions = await listAttemptQuestions(client, attempt.data.id);
  if (questions.error) return { data: null, error: questions.error };
  return { data: { attempt: attempt.data, questions: questions.data }, error: null };
}

export async function startAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<ExaminationAttempt>> {
  const attempt = await getAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');
  if (!canTransitionAttempt(attempt.data.status, 'in_progress')) {
    return fail('conflict', `An attempt in state "${attempt.data.status}" cannot start.`);
  }
  // startedAt is set at insert (see insertAttempt); the trigger forbids changing it.
  return updateAttempt(client, userId, attemptId, {
    status: 'in_progress',
  });
}

export async function saveAnswers(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  answers: readonly AttemptAnswerInput[],
): Promise<ApiResult<AttemptQuestion[]>> {
  const attempt = await getAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');
  if (!isAttemptMutable(attempt.data.status)) {
    return fail('conflict', 'A submitted attempt is read-only.');
  }

  const positions = new Set(answers.map((answer) => answer.position));
  if (positions.size !== answers.length) {
    return fail('invalid_input', 'Two answers use the same position.');
  }
  const references = new Set(answers.map((answer) => answer.questionReference));
  if (references.size !== answers.length) {
    return fail('invalid_input', 'Two answers use the same question reference.');
  }

  return saveAttemptAnswers(client, attempt.data.id, answers);
}

export async function submitAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<ExaminationAttempt>> {
  const attempt = await getAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');
  if (!canTransitionAttempt(attempt.data.status, 'submitted')) {
    return fail('conflict', `An attempt in state "${attempt.data.status}" cannot be submitted.`);
  }
  return updateAttempt(client, userId, attemptId, {
    status: 'submitted',
    submittedAt: new Date().toISOString(),
  });
}

/**
 * Record the result. Not exposed by an API route yet: there is no question bank
 * and no verified answer key. The method exists so the lifecycle is complete.
 */
export async function evaluateAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  result: { score: number; maxScore: number; resultReference: string | null },
): Promise<ApiResult<ExaminationAttempt>> {
  const attempt = await getAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');
  if (!canTransitionAttempt(attempt.data.status, 'evaluated')) {
    return fail('conflict', `An attempt in state "${attempt.data.status}" cannot be evaluated.`);
  }
  if (!Number.isFinite(result.score) || !Number.isFinite(result.maxScore)) {
    return fail('invalid_input', 'The result must contain a finite score.');
  }
  if (result.maxScore < 0) {
    return fail('invalid_input', 'The maximum score cannot be negative.');
  }
  return updateAttempt(client, userId, attemptId, {
    status: 'evaluated',
    evaluatedAt: new Date().toISOString(),
    score: result.score,
    maxScore: result.maxScore,
    resultReference: result.resultReference,
  });
}

export { ATTEMPT_TRANSITIONS };
