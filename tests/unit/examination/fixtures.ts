import type {
  ExaminationConfiguration,
  Paper,
  SyllabusVersion,
} from '../../../shared/types/examination';

/**
 * Development fixtures. They live only in tests and never become user data.
 * Every value is clearly labelled as a fixture, not an official PSC rule.
 */

const NOW = '2026-12-12T00:00:00.000Z';

export function makePaper(overrides: Partial<Paper> = {}): Paper {
  return {
    id: 'paper-1-id',
    examinationId: 'examination-id',
    code: 'paper-1',
    name: 'Paper I',
    position: 1,
    status: 'draft',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeConfiguration(
  overrides: Partial<ExaminationConfiguration> = {},
): ExaminationConfiguration {
  return {
    id: 'configuration-id',
    paperId: 'paper-1-id',
    syllabusVersionId: null,
    versionLabel: 'fixture-v1',
    status: 'approved',
    isActive: true,
    durationMinutes: 120,
    totalQuestions: 100,
    marksPerQuestion: 1,
    totalMarks: 100,
    negativeMarksPerWrongAnswer: 0.25,
    passingMarks: 40,
    questionSelectionRules: {},
    randomizeQuestionOrder: false,
    randomizeOptionOrder: false,
    availability: 'available',
    verifiedAt: NOW,
    approvedAt: NOW,
    retiredAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeSyllabusVersion(
  overrides: Partial<SyllabusVersion> = {},
): SyllabusVersion {
  return {
    id: 'version-1',
    paperId: 'paper-1-id',
    versionLabel: 'fixture-1',
    publicationDate: null,
    effectiveDate: null,
    sourceReference: 'fixture source, not an official document',
    verificationStatus: 'approved',
    approvalStatus: 'approved',
    isActive: true,
    supersededByVersionId: null,
    verifiedAt: NOW,
    approvedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}
