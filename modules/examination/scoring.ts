/**
 * Scoring rules.
 *
 * Negative marking is a configuration value, never a hardcoded official rule.
 * A wrong answer loses `negativeMarksPerWrongAnswer`; an unanswered question
 * loses nothing. The raw score is returned, even when it is below zero. A
 * caller that needs a floor must apply it explicitly and say so in the UI.
 */

export interface ResponseOutcome {
  correct: boolean;
  /** The question was answered. `false` means unanswered. */
  answered: boolean;
}

export interface ScoreInput {
  marksPerQuestion: number;
  negativeMarksPerWrongAnswer: number;
  responses: readonly ResponseOutcome[];
}

export interface ScoreSummary {
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  unanswered: number;
  /** `score` is never negative here; use `score` for the raw value. */
  isNegative: boolean;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function evaluateResponse(
  outcome: ResponseOutcome,
  marksPerQuestion: number,
  negativeMarksPerWrongAnswer: number,
): number {
  if (!outcome.answered) return 0;
  return outcome.correct ? marksPerQuestion : -negativeMarksPerWrongAnswer;
}

export function summarizeScore(input: ScoreInput): ScoreSummary {
  if (input.marksPerQuestion <= 0) {
    throw new Error('marksPerQuestion must be greater than zero');
  }
  if (input.negativeMarksPerWrongAnswer < 0) {
    throw new Error('negativeMarksPerWrongAnswer cannot be negative');
  }

  let score = 0;
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;

  for (const response of input.responses) {
    if (!response.answered) {
      unanswered += 1;
      continue;
    }
    if (response.correct) {
      correct += 1;
    } else {
      wrong += 1;
    }
    score += evaluateResponse(
      response,
      input.marksPerQuestion,
      input.negativeMarksPerWrongAnswer,
    );
  }

  return {
    score: round2(score),
    maxScore: round2(input.responses.length * input.marksPerQuestion),
    correct,
    wrong,
    unanswered,
    isNegative: score < 0,
  };
}

/** `null` when the configuration has no passing threshold. */
export function hasPassed(score: number, passingMarks: number | null): boolean | null {
  if (passingMarks === null) return null;
  return score >= passingMarks;
}
