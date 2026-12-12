import { QUESTION_LIMITS } from '../../shared/constants/question-bank';
import type { QuestionOrigin } from '../../shared/types/question-bank';

/**
 * Hybrid validation.
 *
 * One confidence score is not enough. Each signal is checked, the reasons are
 * kept, and the decision is one of three:
 *
 * - `blocked`   — a real conflict; the question cannot be stored as usable.
 * - `review`    — it needs a human look before approval.
 * - `auto_approve` — every required condition holds and the source is adequate.
 *
 * Only a generated question can be auto-approved by this rule. A manual question
 * is approved by the user, and the same validation is shown as advice.
 */

export interface ValidationSignals {
  origin: QuestionOrigin;
  /** Correct options found. A single-answer MCQ needs exactly one. */
  correctCount: number;
  optionCount: number;
  stemLength: number;
  explanationLength: number;
  sourceCount: number;
  /** At least one source has a page number. */
  sourceHasPage: boolean;
  sourceExcerptLength: number;
  /** The page text needed review, or its OCR confidence was low. */
  extractionNeedsReview: boolean;
  extractionConfidence: number | null;
  duplicateSimilarity: number;
  /** Known ambiguity markers such as "all of the above". */
  ambiguityFlags: readonly string[];
}

export type ValidationDecision = 'blocked' | 'review' | 'auto_approve';

export interface ValidationOutcome {
  decision: ValidationDecision;
  /** 0 to 1. A summary of the signals, not a substitute for them. */
  confidence: number;
  reasons: string[];
  checks: Record<string, boolean>;
}

const AMBIGUOUS_OPTION_FLAGS = ['all_of_the_above', 'none_of_the_above'];

export function validateQuestionSignals(signals: ValidationSignals): ValidationOutcome {
  const reasons: string[] = [];
  const checks: Record<string, boolean> = {};

  checks.correctAnswer = signals.correctCount === 1;
  checks.enoughOptions = signals.optionCount >= QUESTION_LIMITS.optionsMin;
  checks.stemLength = signals.stemLength >= QUESTION_LIMITS.stemMinLength;
  checks.notDuplicate =
    signals.duplicateSimilarity < QUESTION_LIMITS.duplicateBlockSimilarity;
  checks.noAmbiguity = signals.ambiguityFlags.length === 0;
  checks.hasSource = signals.sourceCount > 0;
  checks.sourceHasPage = signals.sourceHasPage;
  checks.sourceExcerpt = signals.sourceExcerptLength >= 20;
  checks.sourceQuality =
    !signals.extractionNeedsReview &&
    (signals.extractionConfidence === null ||
      signals.extractionConfidence >= QUESTION_LIMITS.sourceConfidenceMin);
  checks.hasExplanation =
    signals.explanationLength > 0 &&
    signals.explanationLength <= QUESTION_LIMITS.explanationMaxLength;
  checks.stemReasonable = signals.stemLength >= 20;

  const blocked =
    !checks.correctAnswer ||
    !checks.enoughOptions ||
    !checks.stemLength ||
    !checks.notDuplicate ||
    !checks.noAmbiguity;

  if (!checks.correctAnswer) reasons.push('A single-answer MCQ must have exactly one correct option.');
  if (!checks.enoughOptions) reasons.push('The question needs at least two answer options.');
  if (!checks.stemLength) reasons.push('The question text is too short.');
  if (!checks.notDuplicate) {
    reasons.push('A near-identical question already exists in the question bank.');
  }
  if (!checks.noAmbiguity) {
    reasons.push('An option such as "all of the above" makes the answer ambiguous.');
  }

  if (!checks.hasSource) reasons.push('The question has no source reference.');
  if (checks.hasSource && !checks.sourceHasPage) {
    reasons.push('The source has no page number, so it cannot be checked.');
  }
  if (checks.hasSource && !checks.sourceExcerpt) {
    reasons.push('The source excerpt is too short to support the answer.');
  }
  if (!checks.sourceQuality) {
    reasons.push('The source page was uncertain or had low extraction confidence.');
  }
  if (!checks.hasExplanation) reasons.push('The question has no explanation.');
  if (!checks.stemReasonable) reasons.push('The question text is very short.');

  let confidence = 1;
  if (!checks.hasSource) confidence -= 0.25;
  else {
    if (!checks.sourceHasPage) confidence -= 0.1;
    if (!checks.sourceExcerpt) confidence -= 0.1;
  }
  if (!checks.sourceQuality) confidence -= 0.15;
  if (!checks.hasExplanation) confidence -= 0.2;
  if (signals.duplicateSimilarity >= QUESTION_LIMITS.duplicateWarnSimilarity) confidence -= 0.1;
  if (!checks.stemReasonable) confidence -= 0.1;
  if (signals.optionCount < 4) confidence -= 0.05;
  if (!checks.noAmbiguity) confidence -= 0.2;
  confidence = Math.max(0, Math.min(1, Number(confidence.toFixed(2))));

  if (blocked) {
    return { decision: 'blocked', confidence, reasons, checks };
  }

  const autoApproveEligible =
    signals.origin === 'generated' &&
    confidence >= QUESTION_LIMITS.autoApproveConfidence &&
    checks.hasSource &&
    checks.sourceHasPage &&
    checks.sourceExcerpt &&
    checks.sourceQuality &&
    checks.hasExplanation &&
    checks.stemReasonable &&
    checks.noAmbiguity &&
    checks.notDuplicate;

  return {
    decision: autoApproveEligible ? 'auto_approve' : 'review',
    confidence,
    reasons:
      reasons.length > 0
        ? reasons
        : autoApproveEligible
          ? ['Every required signal passed. Still editable and reversible.']
          : ['The question has no blocking problem, but it needs a review.'],
    checks,
  };
}

/** A question with no linking fields is clearly unsourced rather than invented. */
export function isUnsourced(input: {
  sourceCount: number;
  sourceDocumentId: string | null;
}): boolean {
  return input.sourceCount === 0;
}
