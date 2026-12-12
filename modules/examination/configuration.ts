import {
  CONFIGURATION_STATUSES,
  EXAMINATION_AVAILABILITIES,
  EXAMINATION_LIMITS,
} from '../../shared/constants/examination';
import type {
  ConfigurationStatus,
  ExaminationAvailability,
  ExaminationConfiguration,
} from '../../shared/types/examination';

/**
 * Examination configuration rules.
 *
 * These are capabilities, not official values. A configuration is only usable
 * when every required value is present AND the status is `approved` AND it is
 * marked active. A row in the database is never enough on its own.
 */

export interface ValidationIssue {
  field: string;
  message: string;
}

export const REQUIRED_CONFIGURATION_FIELDS = [
  'durationMinutes',
  'totalQuestions',
  'marksPerQuestion',
  'totalMarks',
  'negativeMarksPerWrongAnswer',
] as const;

export function isConfigurationStatus(value: string): value is ConfigurationStatus {
  return (CONFIGURATION_STATUSES as readonly string[]).includes(value);
}

export function isAvailability(value: string): value is ExaminationAvailability {
  return (EXAMINATION_AVAILABILITIES as readonly string[]).includes(value);
}

function isPositiveInteger(value: number, max: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

function isNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function validateConfiguration(
  configuration: ExaminationConfiguration,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const {
    durationMinutes,
    totalQuestions,
    marksPerQuestion,
    totalMarks,
    negativeMarksPerWrongAnswer,
    passingMarks,
  } = configuration;

  if (durationMinutes !== null && !isPositiveInteger(durationMinutes, EXAMINATION_LIMITS.durationMinutesMax)) {
    issues.push({
      field: 'durationMinutes',
      message: `Use a whole number of minutes from 1 to ${EXAMINATION_LIMITS.durationMinutesMax}.`,
    });
  }

  if (totalQuestions !== null && !isPositiveInteger(totalQuestions, EXAMINATION_LIMITS.totalQuestionsMax)) {
    issues.push({
      field: 'totalQuestions',
      message: `Use a whole number of questions from 1 to ${EXAMINATION_LIMITS.totalQuestionsMax}.`,
    });
  }

  if (
    marksPerQuestion !== null &&
    (!isNonNegative(marksPerQuestion) || marksPerQuestion <= 0 || marksPerQuestion > EXAMINATION_LIMITS.marksPerQuestionMax)
  ) {
    issues.push({
      field: 'marksPerQuestion',
      message: `Use marks from 0.01 to ${EXAMINATION_LIMITS.marksPerQuestionMax}.`,
    });
  }

  if (totalMarks !== null && !isNonNegative(totalMarks)) {
    issues.push({ field: 'totalMarks', message: 'Total marks cannot be negative.' });
  }

  if (negativeMarksPerWrongAnswer !== null && !isNonNegative(negativeMarksPerWrongAnswer)) {
    issues.push({
      field: 'negativeMarksPerWrongAnswer',
      message: 'Negative marking cannot be below zero. Use 0 when there is no penalty.',
    });
  }

  if (
    negativeMarksPerWrongAnswer !== null &&
    marksPerQuestion !== null &&
    negativeMarksPerWrongAnswer > marksPerQuestion
  ) {
    issues.push({
      field: 'negativeMarksPerWrongAnswer',
      message: 'The penalty cannot be larger than the marks for one correct answer.',
    });
  }

  if (passingMarks !== null && totalMarks !== null && passingMarks > totalMarks) {
    issues.push({
      field: 'passingMarks',
      message: 'Passing marks cannot be larger than the total marks.',
    });
  }

  if (passingMarks !== null && !isNonNegative(passingMarks)) {
    issues.push({ field: 'passingMarks', message: 'Passing marks cannot be negative.' });
  }

  if (
    totalMarks !== null &&
    totalQuestions !== null &&
    marksPerQuestion !== null &&
    Math.abs(totalMarks - totalQuestions * marksPerQuestion) > 0.001
  ) {
    issues.push({
      field: 'totalMarks',
      message: 'Total marks must equal questions multiplied by marks per question.',
    });
  }

  return issues;
}

/** Required values that are still null. */
export function missingConfigurationFields(
  configuration: ExaminationConfiguration,
): string[] {
  return REQUIRED_CONFIGURATION_FIELDS.filter(
    (field) => configuration[field] === null || configuration[field] === undefined,
  );
}

/**
 * A configuration can be approved only when it is verified first, every
 * required value is present and every value passes validation.
 */
export function canApproveConfiguration(configuration: ExaminationConfiguration): boolean {
  return (
    configuration.status === 'verified' &&
    missingConfigurationFields(configuration).length === 0 &&
    validateConfiguration(configuration).length === 0
  );
}

/** The only configuration that may drive an examination. */
export function isUsableConfiguration(configuration: ExaminationConfiguration): boolean {
  return (
    configuration.status === 'approved' &&
    configuration.isActive &&
    missingConfigurationFields(configuration).length === 0 &&
    validateConfiguration(configuration).length === 0
  );
}

/** Starting an attempt also needs an open availability window. */
export function canStartAttempt(configuration: ExaminationConfiguration): boolean {
  return (
    isUsableConfiguration(configuration) &&
    (configuration.availability === 'available' || configuration.availability === 'scheduled')
  );
}

export function canTransitionConfiguration(
  from: ConfigurationStatus,
  to: ConfigurationStatus,
): boolean {
  const transitions: Record<ConfigurationStatus, ConfigurationStatus[]> = {
    unknown: ['draft'],
    draft: ['verified', 'retired'],
    verified: ['approved', 'draft', 'retired'],
    approved: ['retired'],
    retired: [],
  };
  return transitions[from].includes(to);
}

export interface ConfigurationSummary {
  status: ConfigurationStatus;
  isActive: boolean;
  official: boolean;
  reasons: string[];
}

/**
 * Describe a configuration in plain terms for the interface.
 * `official` is false unless the paper has an approved, active, complete config.
 */
export function summarizeConfiguration(
  configuration: ExaminationConfiguration | null,
): ConfigurationSummary {
  if (!configuration) {
    return {
      status: 'unknown',
      isActive: false,
      official: false,
      reasons: ['No examination configuration is recorded.'],
    };
  }
  const reasons = missingConfigurationFields(configuration).map(
    (field) => `${field} is not recorded.`,
  );
  reasons.push(...validateConfiguration(configuration).map((issue) => issue.message));
  if (configuration.status !== 'approved') {
    reasons.push('The configuration is not approved.');
  }
  if (!configuration.isActive) {
    reasons.push('The configuration is not active.');
  }
  const official = isUsableConfiguration(configuration);
  return { status: configuration.status, isActive: configuration.isActive, official, reasons };
}
