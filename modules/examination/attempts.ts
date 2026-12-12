import type { AttemptStatus, ExaminationAttempt } from '../../shared/types/examination';

/**
 * Attempt lifecycle rules.
 *
 * draft → in_progress → submitted → evaluated
 * `abandoned` is the only extra state: the clock ran out or the user gave up.
 * A submitted or evaluated attempt cannot change its answers or its
 * configuration. Historical attempts are kept.
 */

export const ATTEMPT_TRANSITIONS: Record<AttemptStatus, readonly AttemptStatus[]> = {
  draft: ['in_progress', 'abandoned'],
  in_progress: ['submitted', 'abandoned'],
  submitted: ['evaluated'],
  evaluated: [],
  abandoned: [],
};

export function canTransitionAttempt(from: AttemptStatus, to: AttemptStatus): boolean {
  return ATTEMPT_TRANSITIONS[from].includes(to);
}

/** Answers and configuration may change only before submission. */
export function isAttemptMutable(status: AttemptStatus): boolean {
  return status === 'draft' || status === 'in_progress';
}

export function assertAttemptMutable(status: AttemptStatus): void {
  if (!isAttemptMutable(status)) {
    throw new Error('A submitted attempt is read-only.');
  }
}

export interface AttemptOwnershipRecord {
  userId: string;
}

/** Ownership is checked at the service boundary, not only by RLS. */
export function isOwnedBy(attempt: AttemptOwnershipRecord, userId: string): boolean {
  return attempt.userId === userId;
}

export function assertOwnedBy(attempt: AttemptOwnershipRecord, userId: string): void {
  if (!isOwnedBy(attempt, userId)) {
    throw new Error('This attempt belongs to another user.');
  }
}

/** Delete and overwrite are not part of the lifecycle. */
export function canDeleteAttempt(_status: AttemptStatus): boolean {
  return false;
}

export function timeLimitSeconds(durationMinutes: number | null): number | null {
  if (durationMinutes === null) return null;
  return durationMinutes * 60;
}

/** True when the time limit has passed at `now`. */
export function isTimeExpired(
  attempt: Pick<ExaminationAttempt, 'startedAt' | 'timeLimitSeconds'>,
  now: Date,
): boolean {
  if (!attempt.startedAt || attempt.timeLimitSeconds === null) return false;
  const deadline = new Date(attempt.startedAt).getTime() + attempt.timeLimitSeconds * 1000;
  return now.getTime() >= deadline;
}
