/**
 * Question-bank and practice domain types. No framework imports.
 *
 * A question is private to its owner. Its answer key lives in a table with no
 * client grant, so a practice or examination response can never carry it before
 * submission. `null` means "not recorded", never a guessed value.
 */

import type {
  PRACTICE_MODES,
  QUESTION_DIFFICULTIES,
  QUESTION_MAPPING_STATUSES,
  QUESTION_ORIGINS,
  QUESTION_REVIEW_ACTIONS,
  QUESTION_SOURCE_TYPES,
  QUESTION_SOURCE_VERIFICATION,
  QUESTION_STATUSES,
  QUESTION_TYPES,
} from '../constants/question-bank';
import type { ExaminationAttempt } from './examination';

export type QuestionStatus = (typeof QUESTION_STATUSES)[number];
export type QuestionType = (typeof QUESTION_TYPES)[number];
export type QuestionDifficulty = (typeof QUESTION_DIFFICULTIES)[number];
export type QuestionOrigin = (typeof QUESTION_ORIGINS)[number];
export type QuestionMappingStatus = (typeof QUESTION_MAPPING_STATUSES)[number];
export type QuestionSourceType = (typeof QUESTION_SOURCE_TYPES)[number];
export type QuestionSourceVerification = (typeof QUESTION_SOURCE_VERIFICATION)[number];
export type QuestionReviewAction = (typeof QUESTION_REVIEW_ACTIONS)[number];
export type PracticeMode = (typeof PRACTICE_MODES)[number];

export interface QuestionOption {
  id: string;
  questionId: string;
  position: number;
  text: string;
  /** Filled by the API for the owner's editor only. Never sent during an attempt. */
  isCorrect?: boolean;
}

export interface QuestionSource {
  id: string;
  questionId: string;
  documentId: string | null;
  documentChapterId: string | null;
  pageNumber: number | null;
  pageEnd: number | null;
  excerpt: string | null;
  sourceType: QuestionSourceType;
  verificationStatus: QuestionSourceVerification;
  createdAt: string;
}

export interface QuestionVersionSummary {
  id: string;
  questionId: string;
  versionNumber: number;
  stem: string;
  difficulty: QuestionDifficulty;
  changeNote: string | null;
  createdAt: string;
}

export interface QuestionReview {
  id: string;
  questionId: string;
  reviewerId: string;
  action: QuestionReviewAction;
  reason: string | null;
  validationSummary: Record<string, unknown>;
  createdAt: string;
}

export interface Question {
  id: string;
  userId: string;
  paperId: string;
  subjectId: string | null;
  chapterId: string | null;
  topicId: string | null;
  sourceDocumentId: string | null;
  sourceChapterId: string | null;
  questionType: QuestionType;
  stem: string;
  explanation: string | null;
  difficulty: QuestionDifficulty;
  status: QuestionStatus;
  origin: QuestionOrigin;
  generationProvider: string | null;
  aiModel: string | null;
  duplicateKey: string;
  currentVersion: number;
  syllabusMappingStatus: QuestionMappingStatus;
  approvedAt: string | null;
  rejectedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionDetail {
  question: Question;
  options: QuestionOption[];
  sources: QuestionSource[];
  tags: string[];
  versions: QuestionVersionSummary[];
  reviews: QuestionReview[];
  correctPositions: number[];
  /** Null when the question is not linked to a document. */
  documentTitle: string | null;
  /** True when the original file is still stored, so a page can be checked. */
  pageVerificationPossible: boolean;
}

export interface QuestionStats {
  total: number;
  byStatus: Record<QuestionStatus, number>;
  byPaper: Record<string, number>;
  bySubject: Record<string, number>;
  byChapter: Record<string, number>;
  byTopic: Record<string, number>;
  byDifficulty: Record<QuestionDifficulty, number>;
  unmapped: number;
  sourced: number;
  /** Approved questions that are not mapped to a topic. */
  approvedUnmapped: number;
}

/** One part of a frozen practice attempt question. No correct answer here. */
export interface AttemptQuestionSnapshot {
  stem: string;
  explanation?: string | null;
  difficulty?: string;
  options: { position: number; text: string }[];
}

export interface PracticeAttempt extends ExaminationAttempt {
  mode: PracticeMode;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  negativeMarks: number;
  durationSeconds: number | null;
}

export interface PracticeRules {
  mode: PracticeMode;
  paperId: string;
  questionCount: number;
  marksPerQuestion: number;
  negativeMarksPerWrongAnswer: number;
  /** `null` means no timer. */
  durationSeconds: number | null;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  immediateFeedback: boolean;
  scope: {
    subjectId: string | null;
    chapterId: string | null;
    topicId: string | null;
    documentId: string | null;
  };
  /** Where the marking rule came from. */
  rulesSource: 'practice_default' | 'configuration';
  /** Only an examination configuration can carry a passing threshold. */
  passingMarks: number | null;
}

export interface PracticeAttemptQuestion {
  id: string;
  attemptId: string;
  questionId: string | null;
  questionReference: string;
  questionVersionId: string | null;
  position: number;
  questionType: string;
  optionCount: number | null;
  selectedOptions: string[] | null;
  markedForReview: boolean;
  isAnswered: boolean;
  /** Frozen wording. No correct option. */
  snapshot: AttemptQuestionSnapshot;
}

export interface PracticeAttemptView {
  attempt: PracticeAttempt;
  rules: PracticeRules;
  questions: PracticeAttemptQuestion[];
  /** Topic practice only: correctness of each answered question. */
  feedback: Record<
    string,
    { answered: boolean; isCorrect: boolean; correctPositions: number[] }
  >;
  expiresAt: string | null;
}

export interface PracticeResultRow {
  questionReference: string;
  questionId: string | null;
  answered: boolean;
  isCorrect: boolean;
  selectedOptions: string[];
  correctPositions: number[];
  awardedMarks: number;
}

export interface PracticeResultView {
  attempt: PracticeAttempt;
  rules: PracticeRules;
  score: {
    score: number;
    maxScore: number;
    correct: number;
    wrong: number;
    unanswered: number;
    isNegative: boolean;
    passingMarks: number | null;
    passed: boolean | null;
  };
  rows: PracticeResultRow[];
  questions: PracticeAttemptQuestion[];
  /** Only after submission. */
  explanations: Record<string, string | null>;
  sources: Record<string, QuestionSource[]>;
}
