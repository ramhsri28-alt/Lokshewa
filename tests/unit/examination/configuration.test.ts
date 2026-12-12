import { describe, expect, it } from 'vitest';
import {
  canApproveConfiguration,
  canStartAttempt,
  canTransitionConfiguration,
  isUsableConfiguration,
  missingConfigurationFields,
  summarizeConfiguration,
  validateConfiguration,
} from '../../../modules/examination/configuration';
import { makeConfiguration } from './fixtures';

describe('examination configuration', () => {
  it('treats a missing configuration as unknown and not official', () => {
    const summary = summarizeConfiguration(null);
    expect(summary.status).toBe('unknown');
    expect(summary.official).toBe(false);
    expect(summary.reasons).toContain('No examination configuration is recorded.');
  });

  it('lists every required value that is still null', () => {
    const configuration = makeConfiguration({
      durationMinutes: null,
      totalQuestions: null,
      marksPerQuestion: null,
      totalMarks: null,
      negativeMarksPerWrongAnswer: null,
    });
    expect(missingConfigurationFields(configuration)).toEqual([
      'durationMinutes',
      'totalQuestions',
      'marksPerQuestion',
      'totalMarks',
      'negativeMarksPerWrongAnswer',
    ]);
    expect(isUsableConfiguration(configuration)).toBe(false);
  });

  it('accepts a complete, internally consistent configuration', () => {
    expect(validateConfiguration(makeConfiguration())).toEqual([]);
  });

  it('rejects a total that does not match questions multiplied by marks', () => {
    const issues = validateConfiguration(makeConfiguration({ totalMarks: 90 }));
    expect(issues.map((issue) => issue.field)).toContain('totalMarks');
  });

  it('rejects a negative marking rule above the marks per question', () => {
    const issues = validateConfiguration(
      makeConfiguration({ negativeMarksPerWrongAnswer: 2 }),
    );
    expect(issues.map((issue) => issue.field)).toContain('negativeMarksPerWrongAnswer');
  });

  it('rejects passing marks above the total', () => {
    const issues = validateConfiguration(makeConfiguration({ passingMarks: 120 }));
    expect(issues.map((issue) => issue.field)).toContain('passingMarks');
  });

  it('rejects an impossible duration and question count', () => {
    const issues = validateConfiguration(
      makeConfiguration({ durationMinutes: 0, totalQuestions: 0 }),
    );
    const fields = issues.map((issue) => issue.field);
    expect(fields).toContain('durationMinutes');
    expect(fields).toContain('totalQuestions');
  });

  it('does not approve a configuration that is only draft', () => {
    expect(canApproveConfiguration(makeConfiguration({ status: 'draft' }))).toBe(false);
  });

  it('does not approve a verified configuration with a missing value', () => {
    expect(
      canApproveConfiguration(
        makeConfiguration({ status: 'verified', durationMinutes: null }),
      ),
    ).toBe(false);
  });

  it('approves a verified and complete configuration', () => {
    expect(canApproveConfiguration(makeConfiguration({ status: 'verified' }))).toBe(true);
  });

  it('does not treat an approved but inactive configuration as usable', () => {
    const summary = summarizeConfiguration(makeConfiguration({ isActive: false }));
    expect(summary.official).toBe(false);
    expect(summary.reasons).toContain('The configuration is not active.');
  });

  it('does not treat a complete configuration as official when unapproved', () => {
    expect(isUsableConfiguration(makeConfiguration({ status: 'unknown' }))).toBe(false);
    expect(isUsableConfiguration(makeConfiguration({ status: 'draft' }))).toBe(false);
    expect(isUsableConfiguration(makeConfiguration({ status: 'verified' }))).toBe(false);
    expect(isUsableConfiguration(makeConfiguration({ status: 'retired' }))).toBe(false);
  });

  it('starts an attempt only when approved, active and open', () => {
    expect(canStartAttempt(makeConfiguration())).toBe(true);
    expect(canStartAttempt(makeConfiguration({ availability: 'unavailable' }))).toBe(false);
    expect(canStartAttempt(makeConfiguration({ availability: 'closed' }))).toBe(false);
  });

  it('allows a scheduled configuration to open later', () => {
    expect(canStartAttempt(makeConfiguration({ availability: 'scheduled' }))).toBe(true);
  });

  it('follows the configuration lifecycle', () => {
    expect(canTransitionConfiguration('unknown', 'draft')).toBe(true);
    expect(canTransitionConfiguration('draft', 'verified')).toBe(true);
    expect(canTransitionConfiguration('verified', 'approved')).toBe(true);
    expect(canTransitionConfiguration('approved', 'retired')).toBe(true);
    expect(canTransitionConfiguration('retired', 'approved')).toBe(false);
    expect(canTransitionConfiguration('unknown', 'approved')).toBe(false);
  });
});
