import { describe, expect, it } from 'vitest';
import {
  assertAttemptMutable,
  canDeleteAttempt,
  canTransitionAttempt,
  isAttemptMutable,
  isOwnedBy,
  isTimeExpired,
  timeLimitSeconds,
} from '../../../modules/examination/attempts';

describe('attempt lifecycle', () => {
  it('allows draft to in progress to submitted to evaluated', () => {
    expect(canTransitionAttempt('draft', 'in_progress')).toBe(true);
    expect(canTransitionAttempt('in_progress', 'submitted')).toBe(true);
    expect(canTransitionAttempt('submitted', 'evaluated')).toBe(true);
    expect(canTransitionAttempt('evaluated', 'evaluated')).toBe(false);
  });

  it('refuses to skip a state', () => {
    expect(canTransitionAttempt('draft', 'submitted')).toBe(false);
    expect(canTransitionAttempt('draft', 'evaluated')).toBe(false);
    expect(canTransitionAttempt('in_progress', 'draft')).toBe(false);
  });

  it('refuses to reopen a submitted or evaluated attempt', () => {
    expect(canTransitionAttempt('submitted', 'in_progress')).toBe(false);
    expect(canTransitionAttempt('evaluated', 'in_progress')).toBe(false);
    expect(canTransitionAttempt('abandoned', 'in_progress')).toBe(false);
  });

  it('allows abandoning a draft or a running attempt', () => {
    expect(canTransitionAttempt('draft', 'abandoned')).toBe(true);
    expect(canTransitionAttempt('in_progress', 'abandoned')).toBe(true);
  });

  it('treats only draft and in progress as mutable', () => {
    expect(isAttemptMutable('draft')).toBe(true);
    expect(isAttemptMutable('in_progress')).toBe(true);
    expect(isAttemptMutable('submitted')).toBe(false);
    expect(isAttemptMutable('evaluated')).toBe(false);
    expect(isAttemptMutable('abandoned')).toBe(false);
  });

  it('throws when an answer change is attempted after submission', () => {
    expect(() => assertAttemptMutable('submitted')).toThrow('read-only');
    expect(() => assertAttemptMutable('in_progress')).not.toThrow();
  });

  it('never marks an attempt as deletable', () => {
    for (const status of ['draft', 'in_progress', 'submitted', 'evaluated', 'abandoned'] as const) {
      expect(canDeleteAttempt(status)).toBe(false);
    }
  });

  it('checks ownership', () => {
    expect(isOwnedBy({ userId: 'user-1' }, 'user-1')).toBe(true);
    expect(isOwnedBy({ userId: 'user-1' }, 'user-2')).toBe(false);
  });

  it('derives the time limit from the configured duration', () => {
    expect(timeLimitSeconds(90)).toBe(5400);
    expect(timeLimitSeconds(null)).toBeNull();
  });

  it('detects an expired attempt', () => {
    const started = '2026-12-12T10:00:00.000Z';
    expect(
      isTimeExpired(
        { startedAt: started, timeLimitSeconds: 3600 },
        new Date('2026-12-12T11:00:01.000Z'),
      ),
    ).toBe(true);
    expect(
      isTimeExpired(
        { startedAt: started, timeLimitSeconds: 3600 },
        new Date('2026-12-12T10:30:00.000Z'),
      ),
    ).toBe(false);
    expect(
      isTimeExpired({ startedAt: null, timeLimitSeconds: 3600 }, new Date('2026-12-12T13:00:00Z')),
    ).toBe(false);
  });
});
