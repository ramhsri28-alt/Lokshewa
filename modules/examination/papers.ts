import type { PaperCode } from '../../shared/types/examination';
import type { PaperStatus } from '../../shared/types/examination';
import {
  PAPER_CODES,
  PAPER_LABELS,
  RESERVED_PAPER_CODES,
} from '../../shared/constants/examination';
import type {
  ExaminationConfiguration,
  SyllabusVersion,
} from '../../shared/types/examination';

/**
 * Paper rules.
 * Three papers always exist. Paper II and Paper III stay empty until official
 * PSC material is verified. No syllabus value is invented here.
 */

export { PAPER_CODES, PAPER_LABELS, RESERVED_PAPER_CODES };

export function isPaperCode(value: string): value is PaperCode {
  return (PAPER_CODES as readonly string[]).includes(value);
}

export function isReservedPaper(code: PaperCode): boolean {
  return RESERVED_PAPER_CODES.includes(code);
}

/** An active paper needs an approved syllabus version and an approved config. */
export interface PaperActivationInput {
  code: PaperCode;
  syllabusVersion: SyllabusVersion | null;
  configuration: ExaminationConfiguration | null;
}

export function paperActivationBlockers(input: PaperActivationInput): string[] {
  // Every paper follows the same rule: no paper skips verification.
  const blockers: string[] = [];

  const version = input.syllabusVersion;
  if (!version) {
    blockers.push('No syllabus version is recorded for this paper.');
  } else if (version.verificationStatus !== 'approved' || version.approvalStatus !== 'approved') {
    blockers.push('The syllabus version is not approved.');
  } else if (!version.isActive) {
    blockers.push('The syllabus version is not active.');
  } else if (!version.sourceReference) {
    blockers.push('The syllabus version has no source reference.');
  }

  const configuration = input.configuration;
  if (!configuration) {
    blockers.push('No examination configuration is recorded for this paper.');
  } else if (configuration.status !== 'approved') {
    blockers.push('The examination configuration is not approved.');
  } else if (!configuration.isActive) {
    blockers.push('The examination configuration is not active.');
  } else if (configuration.durationMinutes === null) {
    blockers.push('The examination duration is unknown.');
  } else if (configuration.totalQuestions === null) {
    blockers.push('The question count is unknown.');
  } else if (configuration.negativeMarksPerWrongAnswer === null) {
    blockers.push('The negative-marking rule is unknown.');
  }

  return blockers;
}

export function canActivatePaper(input: PaperActivationInput): boolean {
  return paperActivationBlockers(input).length === 0;
}

/** Only a reserved or draft paper can move to active. */
export function canChangePaperStatus(from: PaperStatus, to: PaperStatus): boolean {
  const transitions: Record<PaperStatus, PaperStatus[]> = {
    reserved: ['draft'],
    draft: ['active', 'retired'],
    active: ['retired'],
    retired: [],
  };
  return transitions[from].includes(to);
}
