import { QUESTION_LIMITS } from '../../shared/constants/question-bank';
import type {
  ExaminationConfiguration,
  AttemptStatus,
  ExaminationAttempt,
} from '../../shared/types/examination';
import type { PracticeMode, PracticeRules } from '../../shared/types/question-bank';
import { canStartAttempt, isUsableConfiguration, missingConfigurationFields } from '../examination/configuration';
import { summarizeScore, type ResponseOutcome, type ScoreSummary } from '../examination/scoring';
import { isTimeExpired } from '../examination/attempts';

/**
 * Practice-mode rules.
 *
 * A topic practice or a subject test uses the user's own practice marking. Only
 * the full simulation uses an approved examination configuration, and it refuses
 * to start without one. No official duration or mark value is assumed anywhere.
 */

export type PracticeRulesResult =
  | { ok: true; rules: PracticeRules }
  | { ok: false; code: 'invalid_input' | 'examination_not_ready'; message: string };

export interface PracticeStartConfig {
  mode: PracticeMode;
  paperId: string;
  count?: number | null;
  randomizeQuestions?: boolean;
  randomizeOptions?: boolean;
  marksPerQuestion?: number | null;
  negativeMarks?: number | null;
  timeLimitMinutes?: number | null;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  documentId?: string | null;
}

export function examSimulationReadiness(configuration: ExaminationConfiguration | null): {
  ready: boolean;
  reason: string;
} {
  if (!configuration) {
    return {
      ready: false,
      reason: 'No examination configuration is recorded for this paper. The full simulation stays closed.',
    };
  }
  const missing = missingConfigurationFields(configuration);
  if (missing.length > 0) {
    return {
      ready: false,
      reason: `The configuration is incomplete: ${missing.join(', ')}.`,
    };
  }
  if (!isUsableConfiguration(configuration)) {
    return {
      ready: false,
      reason: 'The configuration is not approved and active, so an official-pattern simulation cannot start.',
    };
  }
  if (!canStartAttempt(configuration)) {
    return { ready: false, reason: 'The configuration is not open for an attempt.' };
  }
  return { ready: true, reason: 'Approved, active and complete. The simulation can use these values.' };
}

function markingRule(
  marksPerQuestion: number,
  negativeMarks: number,
): { marksPerQuestion: number; negativeMarksPerWrongAnswer: number } | null {
  if (!Number.isFinite(marksPerQuestion) || marksPerQuestion <= 0) return null;
  if (marksPerQuestion > QUESTION_LIMITS.marksPerQuestionMax) return null;
  if (!Number.isFinite(negativeMarks) || negativeMarks < 0) return null;
  if (negativeMarks > marksPerQuestion) return null;
  return { marksPerQuestion, negativeMarksPerWrongAnswer: negativeMarks };
}

export function resolvePracticeRules(
  input: PracticeStartConfig,
  configuration: ExaminationConfiguration | null = null,
): PracticeRulesResult {
  if (input.mode === 'exam_simulation') {
    const readiness = examSimulationReadiness(configuration);
    if (!readiness.ready || !configuration) {
      return { ok: false, code: 'examination_not_ready', message: readiness.reason };
    }
    return {
      ok: true,
      rules: {
        mode: 'exam_simulation',
        paperId: input.paperId,
        questionCount: configuration.totalQuestions!,
        marksPerQuestion: configuration.marksPerQuestion!,
        negativeMarksPerWrongAnswer: configuration.negativeMarksPerWrongAnswer!,
        durationSeconds: configuration.durationMinutes! * 60,
        randomizeQuestions: configuration.randomizeQuestionOrder,
        randomizeOptions: configuration.randomizeOptionOrder,
        immediateFeedback: false,
        scope: { subjectId: null, chapterId: null, topicId: null, documentId: null },
        rulesSource: 'configuration',
        passingMarks: configuration.passingMarks,
      },
    };
  }

  const count = input.count ?? 10;
  if (!Number.isInteger(count) || count < QUESTION_LIMITS.questionCountMin || count > QUESTION_LIMITS.questionCountMax) {
    return {
      ok: false,
      code: 'invalid_input',
      message: `Choose a question count from ${QUESTION_LIMITS.questionCountMin} to ${QUESTION_LIMITS.questionCountMax}.`,
    };
  }

  const marking = markingRule(input.marksPerQuestion ?? 1, input.negativeMarks ?? 0);
  if (!marking) {
    return {
      ok: false,
      code: 'invalid_input',
      message: 'Marks must be above zero, and the penalty cannot be larger than the marks.',
    };
  }

  if (input.mode === 'subject_test' && !input.subjectId) {
    return { ok: false, code: 'invalid_input', message: 'Choose a subject for the subject test.' };
  }

  let durationSeconds: number | null = null;
  if (input.mode === 'subject_test' && input.timeLimitMinutes) {
    if (
      !Number.isInteger(input.timeLimitMinutes) ||
      input.timeLimitMinutes < 1 ||
      input.timeLimitMinutes > QUESTION_LIMITS.timeLimitMinutesMax
    ) {
      return { ok: false, code: 'invalid_input', message: 'The practice timer is out of range.' };
    }
    durationSeconds = input.timeLimitMinutes * 60;
  }

  return {
    ok: true,
    rules: {
      mode: input.mode,
      paperId: input.paperId,
      questionCount: count,
      marksPerQuestion: marking.marksPerQuestion,
      negativeMarksPerWrongAnswer: marking.negativeMarksPerWrongAnswer,
      durationSeconds,
      randomizeQuestions: input.randomizeQuestions ?? false,
      randomizeOptions: input.randomizeOptions ?? false,
      immediateFeedback: input.mode === 'topic_practice',
      scope: {
        subjectId: input.subjectId ?? null,
        chapterId: input.chapterId ?? null,
        topicId: input.topicId ?? null,
        documentId: input.documentId ?? null,
      },
      rulesSource: 'practice_default',
      passingMarks: null,
    },
  };
}

/** Read back the rules frozen on an attempt. Never recomputed from today's data. */
export function rulesFromSnapshot(snapshot: Record<string, unknown>): PracticeRules | null {
  const mode = snapshot.mode;
  if (mode !== 'topic_practice' && mode !== 'subject_test' && mode !== 'exam_simulation') {
    return null;
  }
  const scope = (snapshot.scope ?? {}) as Record<string, unknown>;
  const numberOrNull = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;

  const marks = numberOrNull(snapshot.marksPerQuestion);
  const negative = numberOrNull(snapshot.negativeMarksPerWrongAnswer);
  const count = numberOrNull(snapshot.questionCount);
  const paperId = typeof snapshot.paperId === 'string' ? snapshot.paperId : '';
  if (marks === null || negative === null || count === null || paperId.length === 0) return null;

  return {
    mode,
    paperId,
    questionCount: count,
    marksPerQuestion: marks,
    negativeMarksPerWrongAnswer: negative,
    durationSeconds: numberOrNull(snapshot.durationSeconds),
    randomizeQuestions: snapshot.randomizeQuestions === true,
    randomizeOptions: snapshot.randomizeOptions === true,
    immediateFeedback: snapshot.immediateFeedback === true,
    scope: {
      subjectId: typeof scope.subjectId === 'string' ? scope.subjectId : null,
      chapterId: typeof scope.chapterId === 'string' ? scope.chapterId : null,
      topicId: typeof scope.topicId === 'string' ? scope.topicId : null,
      documentId: typeof scope.documentId === 'string' ? scope.documentId : null,
    },
    rulesSource: snapshot.rulesSource === 'configuration' ? 'configuration' : 'practice_default',
    passingMarks: numberOrNull(snapshot.passingMarks),
  };
}

/**
 * Whether the API may send a correct answer to the browser.
 * Topic practice shows it after the answer. A test or simulation hides it until
 * the attempt is submitted, and the answer key table has no client grant anyway.
 */
export function canRevealAnswers(mode: PracticeMode, status: AttemptStatus): boolean {
  if (mode === 'topic_practice') return true;
  return status === 'submitted' || status === 'evaluated';
}

export function canShowImmediateFeedback(mode: PracticeMode, status: AttemptStatus): boolean {
  return mode === 'topic_practice' && (status === 'in_progress' || status === 'draft');
}

export function isAttemptOverdue(
  attempt: Pick<ExaminationAttempt, 'startedAt' | 'timeLimitSeconds'>,
  now: Date = new Date(),
): boolean {
  return isTimeExpired(attempt, now);
}

export function deadlineOf(
  attempt: Pick<ExaminationAttempt, 'startedAt' | 'timeLimitSeconds'>,
): string | null {
  if (!attempt.startedAt || attempt.timeLimitSeconds === null) return null;
  return new Date(
    new Date(attempt.startedAt).getTime() + attempt.timeLimitSeconds * 1000,
  ).toISOString();
}

export function responsesFromResults(
  rows: readonly { answered: boolean; isCorrect: boolean }[],
): ResponseOutcome[] {
  return rows.map((row) => ({ answered: row.answered, correct: row.isCorrect }));
}

export function summarizePractice(
  rules: PracticeRules,
  rows: readonly { answered: boolean; isCorrect: boolean }[],
): ScoreSummary {
  return summarizeScore({
    marksPerQuestion: rules.marksPerQuestion,
    negativeMarksPerWrongAnswer: rules.negativeMarksPerWrongAnswer,
    responses: responsesFromResults(rows),
  });
}

export { canStartAttempt, isUsableConfiguration };
