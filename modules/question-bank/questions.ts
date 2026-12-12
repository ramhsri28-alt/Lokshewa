import {
  QUESTION_LIMITS,
  QUESTION_STATUSES,
} from '../../shared/constants/question-bank';
import type { QuestionDifficulty, QuestionStatus, QuestionType } from '../../shared/types/question-bank';

/**
 * Question rules.
 *
 * These are structural rules only. No official marking rule, subject or topic is
 * encoded here. A question reaches practice only when it is approved.
 */

export interface QuestionIssue {
  field: string;
  message: string;
}

export interface QuestionDraft {
  questionType: QuestionType;
  stem: string;
  options: readonly { text: string }[];
  correctPositions: readonly number[];
  explanation: string | null;
  difficulty: QuestionDifficulty;
}

/** Options are numbered from 1 in the order they were given. */
export function normaliseOptions(
  options: readonly { text: string }[],
): { position: number; text: string }[] {
  return options.map((option, index) => ({
    position: index + 1,
    text: option.text.trim(),
  }));
}

export function validateQuestionDraft(draft: QuestionDraft): QuestionIssue[] {
  const issues: QuestionIssue[] = [];
  const stem = draft.stem.trim();

  if (draft.questionType !== 'mcq_single') {
    issues.push({ field: 'questionType', message: 'Only a single-answer MCQ is supported.' });
  }
  if (stem.length < QUESTION_LIMITS.stemMinLength) {
    issues.push({
      field: 'stem',
      message: `The question needs at least ${QUESTION_LIMITS.stemMinLength} characters.`,
    });
  }
  if (stem.length > QUESTION_LIMITS.stemMaxLength) {
    issues.push({ field: 'stem', message: 'The question is too long.' });
  }

  if (draft.options.length < QUESTION_LIMITS.optionsMin) {
    issues.push({
      field: 'options',
      message: `Give at least ${QUESTION_LIMITS.optionsMin} answer options.`,
    });
  }
  if (draft.options.length > QUESTION_LIMITS.optionsMax) {
    issues.push({
      field: 'options',
      message: `Use at most ${QUESTION_LIMITS.optionsMax} answer options.`,
    });
  }

  const seen = new Set<string>();
  draft.options.forEach((option, index) => {
    const text = option.text.trim();
    if (text.length === 0) {
      issues.push({ field: `options.${index}`, message: 'An option is empty.' });
      return;
    }
    if (text.length > QUESTION_LIMITS.optionTextMaxLength) {
      issues.push({ field: `options.${index}`, message: 'An option is too long.' });
    }
    const normalised = text.toLowerCase();
    if (seen.has(normalised)) {
      issues.push({ field: `options.${index}`, message: 'Two options have the same text.' });
    }
    seen.add(normalised);
  });

  const positions = [...draft.correctPositions];
  if (new Set(positions).size !== positions.length) {
    issues.push({ field: 'correctPositions', message: 'The correct option is repeated.' });
  }
  if (positions.length !== 1) {
    issues.push({
      field: 'correctPositions',
      message: 'A single-answer MCQ needs exactly one correct option.',
    });
  }
  if (positions.some((position) => !Number.isInteger(position) || position < 1 || position > draft.options.length)) {
    issues.push({
      field: 'correctPositions',
      message: 'The correct option must be one of the given options.',
    });
  }

  if (draft.explanation && draft.explanation.length > QUESTION_LIMITS.explanationMaxLength) {
    issues.push({ field: 'explanation', message: 'The explanation is too long.' });
  }

  return issues;
}

/** Allowed status changes. Archiving keeps the row for historical attempts. */
export const QUESTION_TRANSITIONS: Record<QuestionStatus, readonly QuestionStatus[]> = {
  draft: ['needs_review', 'archived'],
  needs_review: ['approved', 'rejected', 'draft', 'archived'],
  approved: ['needs_review', 'archived'],
  rejected: ['draft', 'archived'],
  archived: ['draft'],
};

export function canTransitionQuestion(from: QuestionStatus, to: QuestionStatus): boolean {
  return QUESTION_TRANSITIONS[from].includes(to);
}

/** An archived question is read-only. Every other state can be edited. */
export function isQuestionEditable(status: QuestionStatus): boolean {
  return status !== 'archived';
}

/** Only an approved question may reach practice or an examination simulation. */
export function canSelectForPractice(status: QuestionStatus): boolean {
  return status === 'approved';
}

/** Editing an approved question takes it back to review; it is not silently re-approved. */
export function statusAfterEdit(status: QuestionStatus): QuestionStatus {
  if (status === 'approved') return 'needs_review';
  if (status === 'needs_review') return 'needs_review';
  return status;
}

export function isQuestionStatus(value: string): value is QuestionStatus {
  return (QUESTION_STATUSES as readonly string[]).includes(value);
}
