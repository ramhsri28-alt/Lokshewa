import type {
  ExaminationConfiguration,
  PaperOverview,
  PaperReadiness,
  SyllabusVersion,
} from '../../shared/types/examination';
import { isReservedPaper } from './papers';

/**
 * Readiness of one paper for a real examination.
 *
 * The states are deliberately separate. `official_active` needs an approved
 * and active syllabus version, an approved and active configuration, and no
 * reserved paper. Nothing becomes official because a row exists.
 */

export function paperReadiness(input: {
  code: PaperOverview['code'];
  syllabusVersion: SyllabusVersion | null;
  configuration: ExaminationConfiguration | null;
}): PaperReadiness {
  if (isReservedPaper(input.code)) return 'reserved';

  const configuration = input.configuration;
  if (!configuration) return 'no_configuration';
  if (configuration.status === 'unknown') return 'unknown_configuration';
  if (configuration.status === 'draft') return 'draft_configuration';
  if (configuration.status !== 'approved') return 'config_not_approved';
  if (!configuration.isActive) return 'config_not_active';
  if (
    configuration.durationMinutes === null ||
    configuration.totalQuestions === null ||
    configuration.marksPerQuestion === null ||
    configuration.totalMarks === null ||
    configuration.negativeMarksPerWrongAnswer === null
  ) {
    return 'incomplete_configuration';
  }

  const version = input.syllabusVersion;
  if (!version || !version.isActive) return 'config_not_active';
  if (version.verificationStatus !== 'approved' || version.approvalStatus !== 'approved') {
    return 'config_not_active';
  }
  return 'official_active';
}

export function readinessLabel(readiness: PaperReadiness): string {
  switch (readiness) {
    case 'reserved':
      return 'Reserved. No syllabus or examination rules are recorded.';
    case 'no_configuration':
      return 'Unknown. No examination configuration is recorded.';
    case 'unknown_configuration':
      return 'Unknown configuration.';
    case 'draft_configuration':
      return 'Draft configuration. Not usable.';
    case 'config_not_approved':
      return 'Configuration is not approved.';
    case 'config_not_active':
      return 'Configuration is not active.';
    case 'incomplete_configuration':
      return 'Configuration is incomplete.';
    case 'official_active':
      return 'Approved and active.';
  }
}

/** Study content of any kind can be linked only to an approved syllabus version. */
export function acceptsStudyContent(version: SyllabusVersion | null): boolean {
  return Boolean(
    version && version.verificationStatus === 'approved' && version.approvalStatus === 'approved',
  );
}
