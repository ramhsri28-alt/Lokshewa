import type { PracticeAttempt } from '../../shared/types/question-bank';
import type { NewsArticle } from '../../shared/types/current-affairs';
import type { Document, StudyNote } from '../../shared/types/library';

/**
 * Real dashboard numbers only.
 *
 * A user with no work gets zeros, never a sample score. Accuracy is counted
 * only over submitted or evaluated attempts that have recorded counts.
 * The weekly row is practice activity only (all modes); mock sets count only
 * exam_simulation attempts, never topic practice.
 * Streak counts consecutive calendar days (in the user's time zone) that end
 * today or yesterday and contain a practice attempt or reach a submitted /
 * evaluated attempt. With no activity the streak is 0.
 */

export interface DashboardStats {
  /** Exact answered-question counts over graded attempts. */
  accuracyPercent: number | null;
  correctCount: number;
  wrongCount: number;
  answeredCount: number;
  mcqsSolved: number;
  mockSetCount: number;
  examAttemptCount: number;
  inProgressCount: number;
  lastPractice: PracticeAttempt | null;
  streakDays: number;
  activeDaysThisWeek: number;
  documentCount: number;
  noteCount: number;
  latestArticle: NewsArticle | null;
  /** MCQs solved today (graded attempts active today). */
  mcqsSolvedToday?: number;
}

const DAY_MS = 86_400_000;

function dayKeyInTimezone(instant: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(instant);
  } catch {
    return instant.toISOString().slice(0, 10);
  }
}

function parseDayKey(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function isGraded(attempt: PracticeAttempt): boolean {
  return attempt.status === 'submitted' || attempt.status === 'evaluated';
}

function attemptActivityDay(attempt: PracticeAttempt, timezone: string): string | null {
  const candidates = [
    attempt.submittedAt,
    attempt.evaluatedAt,
    attempt.startedAt,
    attempt.createdAt,
  ].filter((value): value is string => Boolean(value));
  // A submitted/evaluated attempt counts on its finish day when we have one.
  // Otherwise its start/create day counts.
  if (isGraded(attempt)) {
    const finish = attempt.submittedAt ?? attempt.evaluatedAt;
    if (finish) return dayKeyInTimezone(new Date(finish), timezone);
  }
  const first = candidates[0];
  return first ? dayKeyInTimezone(new Date(first), timezone) : null;
}

export function computeStreak(
  attempts: readonly PracticeAttempt[],
  now: Date,
  timezone: string,
): number {
  const days = new Set<string>();
  for (const attempt of attempts) {
    const day = attemptActivityDay(attempt, timezone);
    if (day) days.add(day);
  }
  if (days.size === 0) return 0;

  const todayKey = dayKeyInTimezone(now, timezone);
  const todayMs = parseDayKey(todayKey);
  const yesterdayKey = dayKeyInTimezone(new Date(now.getTime() - DAY_MS), timezone);
  // Forgive a not-yet-started today; a run that ended yesterday still counts.
  let cursorMs: number;
  if (days.has(todayKey)) cursorMs = todayMs;
  else if (days.has(yesterdayKey)) cursorMs = parseDayKey(yesterdayKey);
  else return 0;

  let streak = 0;
  while (days.has(dayKeyInTimezone(new Date(cursorMs), 'UTC'))) {
    streak += 1;
    cursorMs -= DAY_MS;
  }
  return streak;
}

function activeDaysLast7(attempts: readonly PracticeAttempt[], now: Date, timezone: string): number {
  const days = new Set<string>();
  for (const attempt of attempts) {
    const day = attemptActivityDay(attempt, timezone);
    if (day) days.add(day);
  }
  let count = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const key = dayKeyInTimezone(new Date(now.getTime() - offset * DAY_MS), timezone);
    if (days.has(key)) count += 1;
  }
  return count;
}

export function buildDashboardStats(input: {
  attempts: readonly PracticeAttempt[];
  documents: readonly Document[];
  notes: readonly StudyNote[];
  latestArticle: NewsArticle | null;
  now: Date;
  timezone: string;
}): DashboardStats {
  const graded = input.attempts.filter(isGraded);
  let correct = 0;
  let wrong = 0;
  for (const attempt of graded) {
    correct += Number.isFinite(attempt.correctCount) ? attempt.correctCount : 0;
    wrong += Number.isFinite(attempt.wrongCount) ? attempt.wrongCount : 0;
  }
  const answered = correct + wrong;

  const sortedByRecency = [...input.attempts].sort((a, b) => {
    const aTime = new Date(a.submittedAt ?? a.startedAt ?? a.createdAt).getTime();
    const bTime = new Date(b.submittedAt ?? b.startedAt ?? b.createdAt).getTime();
    return bTime - aTime;
  });

  const todayKey = dayKeyInTimezone(input.now, input.timezone);
  const mcqsSolvedToday = graded
    .filter((a) => attemptActivityDay(a, input.timezone) === todayKey)
    .reduce((sum, a) => sum + (Number.isFinite(a.correctCount + a.wrongCount) ? a.correctCount + a.wrongCount : 0), 0);

  return {
    accuracyPercent:
      answered > 0 ? Math.round((correct / answered) * 1000) / 10 : null,
    correctCount: correct,
    wrongCount: wrong,
    answeredCount: answered,
    mcqsSolved: graded.length > 0 ? answered : 0,
    mockSetCount: input.attempts.filter((a) => a.mode === 'exam_simulation').length,
    examAttemptCount: graded.length,
    inProgressCount: input.attempts.filter(
      (a) => a.status === 'draft' || a.status === 'in_progress',
    ).length,
    lastPractice: sortedByRecency[0] ?? null,
    streakDays: computeStreak(input.attempts, input.now, input.timezone),
    activeDaysThisWeek: activeDaysLast7(input.attempts, input.now, input.timezone),
    documentCount: input.documents.length,
    noteCount: input.notes.length,
    latestArticle: input.latestArticle,
    mcqsSolvedToday,
  };
}
