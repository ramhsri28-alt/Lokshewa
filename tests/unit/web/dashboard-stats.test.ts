import { describe, expect, it } from 'vitest';
import { buildDashboardStats, computeStreak } from '@modules/progress-analytics/dashboard-stats';
import type { PracticeAttempt } from '@shared/types/question-bank';

function attempt(partial: Partial<PracticeAttempt>): PracticeAttempt {
  return {
    id: partial.id ?? 'a1',
    userId: 'u1',
    paperId: 'paper-1',
    configurationId: '',
    configurationSnapshot: {},
    status: partial.status ?? 'submitted',
    startedAt: partial.startedAt ?? null,
    submittedAt: partial.submittedAt ?? null,
    evaluatedAt: partial.evaluatedAt ?? null,
    timeLimitSeconds: null,
    score: partial.score ?? null,
    maxScore: partial.maxScore ?? null,
    resultReference: null,
    createdAt: partial.createdAt ?? '2026-12-14T10:00:00.000Z',
    updatedAt: partial.updatedAt ?? '2026-12-14T10:00:00.000Z',
    mode: partial.mode ?? 'topic_practice',
    correctCount: partial.correctCount ?? 0,
    wrongCount: partial.wrongCount ?? 0,
    unansweredCount: partial.unansweredCount ?? 0,
    negativeMarks: 0,
    durationSeconds: null,
  };
}

describe('dashboard stats with no work', () => {
  it('shows zero everywhere and no accuracy number', () => {
    const stats = buildDashboardStats({
      attempts: [],
      documents: [],
      notes: [],
      latestArticle: null,
      now: new Date('2026-12-14T12:00:00.000Z'),
      timezone: 'Asia/Kathmandu',
    });
    expect(stats.accuracyPercent).toBeNull();
    expect(stats.mcqsSolved).toBe(0);
    expect(stats.mockSetCount).toBe(0);
    expect(stats.streakDays).toBe(0);
    expect(stats.documentCount).toBe(0);
    expect(stats.noteCount).toBe(0);
    expect(stats.lastPractice).toBeNull();
  });

  it('counts only submitted attempts for accuracy and only exam_simulation for mock sets', () => {
    const stats = buildDashboardStats({
      attempts: [
        attempt({
          id: 'graded',
          status: 'submitted',
          mode: 'exam_simulation',
          correctCount: 8,
          wrongCount: 2,
          submittedAt: '2026-12-14T08:00:00.000Z',
        }),
        attempt({
          id: 'draft',
          status: 'draft',
          mode: 'topic_practice',
          correctCount: 99,
          wrongCount: 99,
          submittedAt: null,
        }),
      ],
      documents: [],
      notes: [],
      latestArticle: null,
      now: new Date('2026-12-14T12:00:00.000Z'),
      timezone: 'UTC',
    });
    expect(stats.correctCount).toBe(8);
    expect(stats.wrongCount).toBe(2);
    expect(stats.accuracyPercent).toBe(80);
    expect(stats.mcqsSolved).toBe(10);
    expect(stats.mockSetCount).toBe(1);
    expect(stats.inProgressCount).toBe(1);
  });

  it('streak is 0 with no attempts and 1 with an attempt today', () => {
    const now = new Date('2026-12-14T12:00:00.000Z');
    expect(computeStreak([], now, 'UTC')).toBe(0);
    expect(
      computeStreak([attempt({ submittedAt: '2026-12-14T09:00:00.000Z' })], now, 'UTC'),
    ).toBe(1);
  });

  it('streak counts three consecutive days ending today', () => {
    const now = new Date('2026-12-14T12:00:00.000Z');
    const streak = computeStreak(
      [
        attempt({ id: '1', submittedAt: '2026-12-12T09:00:00.000Z' }),
        attempt({ id: '2', submittedAt: '2026-12-13T09:00:00.000Z' }),
        attempt({ id: '3', submittedAt: '2026-12-14T09:00:00.000Z' }),
      ],
      now,
      'UTC',
    );
    expect(streak).toBe(3);
  });
});
