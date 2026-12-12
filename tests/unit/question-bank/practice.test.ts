import { describe, expect, it } from 'vitest';
import {
  canShowImmediateFeedback,
  deadlineOf,
  examSimulationReadiness,
  isAttemptOverdue,
  resolvePracticeRules,
  rulesFromSnapshot,
  summarizePractice,
} from '@modules/question-bank/practice';
import type { ExaminationConfiguration } from '@shared/types/examination';

const usableConfiguration: ExaminationConfiguration = {
  id: 'config-1',
  paperId: 'paper-1',
  syllabusVersionId: null,
  versionLabel: 'test-config',
  status: 'approved',
  isActive: true,
  durationMinutes: 120,
  totalQuestions: 100,
  marksPerQuestion: 1,
  totalMarks: 100,
  negativeMarksPerWrongAnswer: 0.25,
  passingMarks: 40,
  questionSelectionRules: {},
  randomizeQuestionOrder: true,
  randomizeOptionOrder: false,
  availability: 'available',
  verifiedAt: '2026-01-01T00:00:00.000Z',
  approvedAt: '2026-01-02T00:00:00.000Z',
  retiredAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

describe('practice rules', () => {
  it('uses the personal default for topic practice and no timer', () => {
    const result = resolvePracticeRules({ mode: 'topic_practice', paperId: 'paper-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rules.questionCount).toBe(10);
    expect(result.rules.marksPerQuestion).toBe(1);
    expect(result.rules.durationSeconds).toBeNull();
    expect(result.rules.immediateFeedback).toBe(true);
    expect(result.rules.rulesSource).toBe('practice_default');
    expect(result.rules.passingMarks).toBeNull();
  });

  it('needs a subject for a subject test and accepts an optional timer', () => {
    const missing = resolvePracticeRules({ mode: 'subject_test', paperId: 'paper-1' });
    expect(missing.ok).toBe(false);

    const withTimer = resolvePracticeRules({
      mode: 'subject_test',
      paperId: 'paper-1',
      subjectId: 'subject-1',
      timeLimitMinutes: 25,
    });
    expect(withTimer.ok).toBe(true);
    if (!withTimer.ok) return;
    expect(withTimer.rules.durationSeconds).toBe(1500);
    expect(withTimer.rules.immediateFeedback).toBe(false);
  });

  it('refuses a count or marking rule outside the limits', () => {
    expect(
      resolvePracticeRules({ mode: 'topic_practice', paperId: 'paper-1', count: 0 }).ok,
    ).toBe(false);
    expect(
      resolvePracticeRules({
        mode: 'topic_practice',
        paperId: 'paper-1',
        marksPerQuestion: 1,
        negativeMarks: 2,
      }).ok,
    ).toBe(false);
  });

  it('closes a simulation with no configuration instead of inventing values', () => {
    const result = resolvePracticeRules({ mode: 'exam_simulation', paperId: 'paper-1' }, null);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('examination_not_ready');
    expect(result.message).toContain('configuration');
  });

  it('keeps a simulation closed for a draft configuration', () => {
    const readiness = examSimulationReadiness({ ...usableConfiguration, status: 'draft' });
    expect(readiness.ready).toBe(false);
  });

  it('uses an approved active configuration exactly as recorded', () => {
    const result = resolvePracticeRules(
      { mode: 'exam_simulation', paperId: 'paper-1' },
      usableConfiguration,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rules.questionCount).toBe(100);
    expect(result.rules.durationSeconds).toBe(7200);
    expect(result.rules.negativeMarksPerWrongAnswer).toBe(0.25);
    expect(result.rules.passingMarks).toBe(40);
    expect(result.rules.rulesSource).toBe('configuration');
  });

  it('reads frozen rules back without recomputing them', () => {
    const resolved = resolvePracticeRules({ mode: 'topic_practice', paperId: 'paper-1', count: 7 });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const frozen = JSON.parse(JSON.stringify(resolved.rules)) as Record<string, unknown>;
    expect(rulesFromSnapshot(frozen)).toEqual(resolved.rules);
    expect(rulesFromSnapshot({})).toBeNull();
  });

  it('marks the attempt overdue from the frozen timer', () => {
    const attempt = {
      startedAt: '2026-01-01T10:00:00.000Z',
      timeLimitSeconds: 600,
    };
    expect(deadlineOf(attempt)).toBe('2026-01-01T10:10:00.000Z');
    expect(isAttemptOverdue(attempt, new Date('2026-01-01T10:05:00.000Z'))).toBe(false);
    expect(isAttemptOverdue(attempt, new Date('2026-01-01T10:11:00.000Z'))).toBe(true);
    expect(deadlineOf({ startedAt: '2026-01-01T10:00:00.000Z', timeLimitSeconds: null })).toBeNull();
  });
});

describe('immediate feedback', () => {
  it('is open for an in-progress topic practice only', () => {
    expect(canShowImmediateFeedback('topic_practice', 'in_progress')).toBe(true);
    expect(canShowImmediateFeedback('topic_practice', 'submitted')).toBe(false);
    expect(canShowImmediateFeedback('subject_test', 'in_progress')).toBe(false);
    expect(canShowImmediateFeedback('exam_simulation', 'in_progress')).toBe(false);
  });
});

describe('practice scoring', () => {
  const rules = {
    mode: 'topic_practice' as const,
    paperId: 'paper-1',
    questionCount: 4,
    marksPerQuestion: 2,
    negativeMarksPerWrongAnswer: 0.5,
    durationSeconds: null,
    randomizeQuestions: false,
    randomizeOptions: false,
    immediateFeedback: true,
    scope: { subjectId: null, chapterId: null, topicId: null, documentId: null },
    rulesSource: 'practice_default' as const,
    passingMarks: null,
  };

  it('penalises a wrong answer but never an unanswered one', () => {
    const summary = summarizePractice(rules, [
      { answered: true, isCorrect: true },
      { answered: true, isCorrect: false },
      { answered: false, isCorrect: false },
      { answered: false, isCorrect: false },
    ]);
    expect(summary.score).toBe(1.5);
    expect(summary.maxScore).toBe(8);
    expect(summary.correct).toBe(1);
    expect(summary.wrong).toBe(1);
    expect(summary.unanswered).toBe(2);
  });

  it('gives the same score for the same frozen rules and answers', () => {
    const rows = [
      { answered: true, isCorrect: false },
      { answered: true, isCorrect: false },
    ];
    expect(summarizePractice(rules, rows)).toEqual(summarizePractice(rules, rows));
    expect(summarizePractice(rules, rows).isNegative).toBe(true);
  });
});
