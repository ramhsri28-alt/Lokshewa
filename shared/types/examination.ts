/**
 * Examination domain types. No framework imports.
 *
 * The shapes mirror the tables in
 * supabase/migrations/20261212000000_create_examination_foundation.sql.
 * A `null` value means "not captured yet" and is never a guessed default.
 */

import type {
  APPROVAL_STATUSES,
  ATTEMPT_STATUSES,
  CONFIGURATION_STATUSES,
  EXAMINATION_AVAILABILITIES,
  PAPER_CODES,
  PAPER_STATUSES,
  VERIFICATION_STATUSES,
} from '../constants/examination';

export type PaperCode = (typeof PAPER_CODES)[number];
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export type PaperStatus = (typeof PAPER_STATUSES)[number];
export type ConfigurationStatus = (typeof CONFIGURATION_STATUSES)[number];
export type ExaminationAvailability = (typeof EXAMINATION_AVAILABILITIES)[number];
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

export type ExaminationStatus = 'draft' | 'active' | 'retired';

export interface Examination {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: ExaminationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Paper {
  id: string;
  examinationId: string;
  code: PaperCode;
  name: string;
  position: number;
  status: PaperStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SyllabusVersion {
  id: string;
  paperId: string;
  versionLabel: string;
  publicationDate: string | null;
  effectiveDate: string | null;
  sourceReference: string | null;
  verificationStatus: VerificationStatus;
  approvalStatus: ApprovalStatus;
  isActive: boolean;
  supersededByVersionId: string | null;
  verifiedAt: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyllabusNode {
  id: string;
  syllabusVersionId: string;
  title: string;
  position: number;
  status: PaperStatus;
  sourceReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Subject extends SyllabusNode {
  paperId: string;
}

export interface Chapter extends SyllabusNode {
  subjectId: string;
}

export interface Topic extends SyllabusNode {
  chapterId: string;
}

/** A complete, answer-free configuration of one paper. Null means unknown. */
export interface ExaminationConfiguration {
  id: string;
  paperId: string;
  syllabusVersionId: string | null;
  versionLabel: string;
  status: ConfigurationStatus;
  isActive: boolean;
  durationMinutes: number | null;
  totalQuestions: number | null;
  marksPerQuestion: number | null;
  totalMarks: number | null;
  negativeMarksPerWrongAnswer: number | null;
  passingMarks: number | null;
  questionSelectionRules: Record<string, unknown>;
  randomizeQuestionOrder: boolean;
  randomizeOptionOrder: boolean;
  availability: ExaminationAvailability;
  verifiedAt: string | null;
  approvedAt: string | null;
  retiredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type QuestionType = 'mcq_single' | 'mcq_multiple';

export interface AttemptQuestion {
  id: string;
  attemptId: string;
  /** Opaque reference until the question bank exists (Stage 4). */
  questionReference: string;
  position: number;
  questionType: QuestionType;
  optionCount: number | null;
  selectedOptions: string[] | null;
  markedForReview: boolean;
  isAnswered: boolean;
  awardedMarks: number | null;
}

export interface ExaminationAttempt {
  id: string;
  userId: string;
  paperId: string;
  configurationId: string;
  /** Frozen copy of the configuration at the moment the attempt was created. */
  configurationSnapshot: Record<string, unknown>;
  status: AttemptStatus;
  startedAt: string | null;
  submittedAt: string | null;
  evaluatedAt: string | null;
  timeLimitSeconds: number | null;
  score: number | null;
  maxScore: number | null;
  /** Points at the stored result once evaluation exists (Stage 4). */
  resultReference: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * How far one paper is from a real, usable examination.
 * Only `official_active` means an approved, active syllabus and configuration.
 */
export type PaperReadiness =
  | 'reserved'
  | 'no_configuration'
  | 'unknown_configuration'
  | 'draft_configuration'
  | 'config_not_approved'
  | 'config_not_active'
  | 'incomplete_configuration'
  | 'official_active';

/** What the temporary overview shows per paper. No fabricated content. */
export interface PaperOverview {
  id: string;
  code: PaperCode;
  name: string;
  position: number;
  status: PaperStatus;
  readiness: PaperReadiness;
  syllabus: {
    versionCount: number;
    activeVersionLabel: string | null;
    activeVersionVerified: boolean;
    contentNodeCount: number;
  };
  configuration: {
    /** `null` when the paper has no configuration row at all. */
    versionLabel: string | null;
    status: ConfigurationStatus | null;
    isActive: boolean;
    hasVerifiedConfiguration: boolean;
    availability: ExaminationAvailability | null;
  };
}
