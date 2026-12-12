/**
 * Fixed examination names and limits.
 * No dependencies. These are structure and safety bounds, never official
 * PSC examination rules.
 */

export const EXAMINATION_CODE = 'nayab-subba';

export const PAPER_CODES = ['paper-1', 'paper-2', 'paper-3'] as const;
export type PaperCode = (typeof PAPER_CODES)[number];

export const PAPER_LABELS: Record<PaperCode, string> = {
  'paper-1': 'Paper I',
  'paper-2': 'Paper II',
  'paper-3': 'Paper III',
};

/** Paper II and Paper III have no content until official material is verified. */
export const RESERVED_PAPER_CODES: readonly PaperCode[] = ['paper-2', 'paper-3'];

export const EXAMINATION_LIMITS = {
  /** 24 hours. A longer paper is almost certainly a data-entry mistake. */
  durationMinutesMax: 1440,
  totalQuestionsMax: 500,
  marksPerQuestionMax: 1000,
  optionCountMin: 2,
  optionCountMax: 10,
  selectionRuleKeyMax: 64,
  versionLabelMax: 64,
  sourceReferenceMax: 2000,
} as const;

export const CONFIGURATION_STATUSES = [
  'unknown',
  'draft',
  'verified',
  'approved',
  'retired',
] as const;

export const VERIFICATION_STATUSES = [
  'unknown',
  'draft',
  'verified',
  'approved',
  'retired',
] as const;

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;

export const PAPER_STATUSES = ['reserved', 'draft', 'active', 'retired'] as const;

export const EXAMINATION_AVAILABILITIES = [
  'unavailable',
  'scheduled',
  'available',
  'closed',
] as const;

export const ATTEMPT_STATUSES = [
  'draft',
  'in_progress',
  'submitted',
  'evaluated',
  'abandoned',
] as const;
