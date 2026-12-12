/**
 * Fixed question-bank and practice values.
 * No dependencies. These are states, limits and labels, never official PSC rules.
 */

export const QUESTION_STATUSES = [
  'draft',
  'needs_review',
  'approved',
  'rejected',
  'archived',
] as const;

/** Only MCQ single-answer is implemented. A new type needs an adapter and a migration. */
export const QUESTION_TYPES = ['mcq_single'] as const;

export const QUESTION_DIFFICULTIES = ['unknown', 'easy', 'medium', 'hard'] as const;

export const QUESTION_ORIGINS = ['manual', 'generated'] as const;

/**
 * Question mapping status. Broader than the syllabus mapping on documents and
 * notes because a question can also wait for a review of its mapping.
 */
export const QUESTION_MAPPING_STATUSES = [
  'unmapped',
  'suggested',
  'confirmed',
  'needs_review',
] as const;

export const QUESTION_SOURCE_TYPES = ['document', 'manual', 'other'] as const;

export const QUESTION_SOURCE_VERIFICATION = [
  'unverified',
  'page_checked',
  'original_deleted',
  'not_applicable',
] as const;

export const PRACTICE_MODES = ['topic_practice', 'subject_test', 'exam_simulation'] as const;

export const QUESTION_REVIEW_ACTIONS = [
  'submitted',
  'approved',
  'rejected',
  'returned',
  'archived',
  'restored',
  'revised',
] as const;

export const QUESTION_STATUS_LABELS: Record<(typeof QUESTION_STATUSES)[number], string> = {
  draft: 'Draft',
  needs_review: 'Needs review',
  approved: 'Approved',
  rejected: 'Rejected',
  archived: 'Archived',
};

export const QUESTION_DIFFICULTY_LABELS: Record<
  (typeof QUESTION_DIFFICULTIES)[number],
  string
> = {
  unknown: 'Not set',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

export const QUESTION_MAPPING_LABELS: Record<
  (typeof QUESTION_MAPPING_STATUSES)[number],
  string
> = {
  unmapped: 'Not mapped to a syllabus topic',
  suggested: 'Mapping suggested, not confirmed',
  confirmed: 'Mapping confirmed',
  needs_review: 'Mapping needs review',
};

export const PRACTICE_MODE_LABELS: Record<(typeof PRACTICE_MODES)[number], string> = {
  topic_practice: 'Topic practice',
  subject_test: 'Subject test',
  exam_simulation: 'Full examination simulation',
};

export const QUESTION_LIMITS = {
  stemMinLength: 10,
  stemMaxLength: 4000,
  optionsMin: 2,
  optionsMax: 6,
  optionTextMaxLength: 1000,
  explanationMaxLength: 4000,
  tagMaxLength: 40,
  tagsMax: 20,
  sourcesMax: 5,
  excerptMaxLength: 1000,
  questionCountMin: 1,
  questionCountMax: 100,
  /** A subject test timer is a personal setting, never an official duration. */
  timeLimitMinutesMax: 300,
  marksPerQuestionMax: 100,
  negativeMarksMax: 100,
  /** Generated content needs this confidence before it may be auto-approved. */
  autoApproveConfidence: 0.85,
  /** At or above this similarity a generated question is blocked as a duplicate. */
  duplicateBlockSimilarity: 0.95,
  /** At or above this similarity a question is sent to review with a warning. */
  duplicateWarnSimilarity: 0.8,
  /** Extraction confidence below this value lowers a generated question's score. */
  sourceConfidenceMin: 0.7,
} as const;
