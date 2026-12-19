import Link from 'next/link';
import { ROUTES } from '@shared/constants/app';
import { PRACTICE_MODE_LABELS } from '@shared/constants/question-bank';
import type { DashboardStats } from '@modules/progress-analytics/dashboard-stats';
import { QuickAiBox } from './quick-ai-box';
import { OnboardingCard } from './onboarding-card';
import { Search } from 'lucide-react';

export interface DashboardHomeProps {
  displayName: string | null;
  email: string | null;
  timezone: string;
  stats: DashboardStats;
  timeZone: string;
  onboarding?: {
    completed: boolean;
    examDate: string | null;
    studyHoursPerDay: number | null;
    dailyQuestionTarget: number | null;
    preferredLanguage: string;
  } | null;
}

const QUOTES = [
  'Success is the result of consistent effort.',
  'Small steps every day reach the summit.',
  'Practice today, succeed tomorrow.',
];

function greetingFor(now: Date, timezone: string): string {
  let hour = now.getHours();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: timezone }).formatToParts(now);
    const parsed = Number(parts.find((p) => p.type === 'hour')?.value ?? NaN);
    if (Number.isFinite(parsed)) hour = parsed % 24;
  } catch {
    // fall back to server local hour
  }
  if (hour < 12) return 'Good Morning!';
  if (hour < 17) return 'Good Afternoon!';
  return 'Good Evening!';
}

function quoteForToday(now: Date, timezone: string): string {
  let daySum = now.getUTCDate();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const y = Number(parts.find((p) => p.type === 'year')?.value ?? now.getUTCFullYear());
    const m = Number(parts.find((p) => p.type === 'month')?.value ?? now.getUTCMonth() + 1);
    const d = Number(parts.find((p) => p.type === 'day')?.value ?? now.getUTCDate());
    daySum = y * 372 + m * 31 + d;
  } catch {
    daySum = now.getUTCDate();
  }
  return QUOTES[Math.abs(daySum) % QUOTES.length]!;
}

function formatDate(value: string | null, timezone: string): string {
  if (!value) return 'Not recorded';
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(new Date(value));
  } catch {
    return new Date(value).toLocaleString('en-GB');
  }
}

function initials(name: string | null, email: string | null): string {
  const source = (name ?? email ?? '').trim();
  if (!source) return '?';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export function DashboardHome({ displayName, email, stats, timeZone, onboarding }: DashboardHomeProps) {
  const onboardingData = onboarding ?? null;
  const hasOnboarding = Boolean(onboardingData?.completed);
  const now = new Date();
  const greeting = greetingFor(now, timeZone);
  const quote = quoteForToday(now, timeZone);
  const firstName = displayName?.trim().split(/\s+/)[0] ?? null;
  const hasAnyActivity = stats.mcqsSolved > 0 || stats.mockSetCount > 0 || stats.documentCount > 0 || stats.noteCount > 0;
  const last = stats.lastPractice;
  const nextHref = last && (last.status === 'draft' || last.status === 'in_progress')
    ? `${ROUTES.practice}/${last.id}`
    : ROUTES.practice;
  const nextLabel = last && (last.status === 'draft' || last.status === 'in_progress')
    ? 'Continue practice'
    : 'Start practice';

  return (
    <div className="flex flex-col gap-5">
      {/* Top bar */}
      <header className="flex items-center justify-between gap-4">
        <p className="sr-only">Signed in as {email ?? 'user'}</p>
        <div className="hidden sm:block">
          <p className="text-label-sm text-ink-secondary">
            {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2.5 rounded-full border border-warm-border bg-warm-sidebar/95 px-3 py-1.5 shadow-sm">
          <Link href={ROUTES.search} aria-label="Search" className="rounded-full p-1.5 text-ink-primary no-underline hover:bg-warm-pill">
            <Search className="h-4 w-4" />
          </Link>
          <Link
            href={ROUTES.currentAffairs}
            aria-label="Notifications — open Current Affairs"
            className="relative rounded-full p-1.5 text-ink-primary no-underline hover:bg-warm-pill"
          >
            <span aria-hidden="true">🔔</span>
            <span aria-hidden="true" className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-accent-orange" />
          </Link>
          <Link
            href={ROUTES.settings}
            className="flex items-center gap-2 rounded-full py-0.5 pl-1 pr-1.5 no-underline hover:bg-warm-pill"
          >
            <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-primary text-label-sm font-semibold text-white">
              {initials(displayName, email)}
            </span>
            <span aria-hidden="true" className="text-base text-ink-secondary">▾</span>
            <span className="sr-only">Open Settings — account</span>
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="flex items-end justify-between gap-6 py-2">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-hero text-ink-primary">{greeting}</h1>
          <p className="text-body-md font-medium text-ink-primary">
            {hasAnyActivity
              ? 'Your hard work today brings you closer to your dream.'
              : 'Start small today. Your first step will fill this page with real progress.'}
          </p>
        </div>
        <blockquote className="max-w-[240px] rounded-xl border border-warm-border bg-warm-sidebar/80 px-4 py-2.5 text-right">
          <p className="text-balance text-label-sm font-medium italic text-ink-primary">“{quote}”</p>
        </blockquote>
      </section>

      {/* Onboarding */}
      {!hasOnboarding ? <OnboardingCard /> : null}

      {/* Countdown + daily target */}
      {hasOnboarding ? (
        <section aria-label="Exam countdown and daily target" className="grid gap-4 sm:grid-cols-2">
          <CountdownCard examDate={onboardingData?.examDate ?? null} />
          <DailyTargetCard
            target={onboardingData?.dailyQuestionTarget ?? 10}
            done={stats.mcqsSolvedToday ?? 0}
          />
        </section>
      ) : null}

      {/* Next step for new users */}
      {!hasAnyActivity ? (
        <section aria-label="Next step" className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
          <h2 className="font-headline text-card-title text-ink-primary">Next step</h2>
          <p className="mt-1 text-body-md text-ink-secondary">
            {stats.documentCount === 0
              ? 'Upload your first photo or PDF to start building notes.'
              : 'Take a 5 question quiz to check what you remember.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href={ROUTES.documents}
              className="inline-flex items-center justify-center rounded-full bg-accent-orange px-5 py-2.5 text-label-md font-semibold text-white no-underline shadow-sm hover:bg-accent-orange-hover"
            >
              Upload your first photo
            </Link>
            <Link
              href={ROUTES.practice}
              className="inline-flex items-center justify-center rounded-full border border-warm-border bg-warm-sidebar px-5 py-2.5 text-label-md font-semibold text-ink-primary no-underline hover:bg-warm-pill"
            >
              Take a 5 question quiz
            </Link>
          </div>
        </section>
      ) : null}

      {/* Quick actions */}
      <section aria-label="Quick actions" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: ROUTES.documents, label: 'Upload document', icon: '📄', text: 'Add photos or PDFs' },
          { href: ROUTES.notes, label: 'Open notes', icon: '📝', text: 'Review extracted text' },
          { href: ROUTES.practice, label: 'Start practice', icon: '🎯', text: 'Quiz yourself' },
          { href: ROUTES.ai, label: 'Ask AI', icon: '✨', text: 'Chat with your notes' },
        ].map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="flex items-center gap-3 rounded-2xl border border-warm-border bg-warm-card/95 p-4 no-underline shadow-sm transition-colors hover:bg-warm-pill"
          >
            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-peach text-xl text-accent-orange">
              {action.icon}
            </span>
            <span className="flex flex-col">
              <span className="text-label-md font-semibold text-ink-primary">{action.label}</span>
              <span className="text-label-sm text-ink-secondary">{action.text}</span>
            </span>
          </Link>
        ))}
      </section>

      {/* Row 1 — real numbers only */}
      <section aria-label="Key Study Metrics" className="grid gap-4 sm:grid-cols-3">
        <article className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card/95 p-4 text-center shadow-sm">
          <div className="flex w-full items-center justify-between">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-lg text-status-emerald">▥</span>
              <h2 className="font-headline text-card-title text-ink-primary">Your Performance</h2>
            </div>
            <Link href={ROUTES.practice} aria-label="Open practice" className="text-lg text-ink-secondary no-underline">→</Link>
          </div>
          <span aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-xl bg-warm-pill text-4xl">🏆</span>
          {stats.accuracyPercent === null ? (
            <div className="flex flex-col gap-0.5">
              <p className="font-mono font-headline text-metric tabular-nums text-ink-primary">0% Accuracy</p>
              <p className="text-label-sm text-ink-secondary">0 MCQs solved — submit a practice set to begin</p>
            </div>
          ) : (
            <div className="flex flex-col gap-0.5">
              <p className="font-mono font-headline text-metric tabular-nums text-ink-primary">{stats.accuracyPercent}% Accuracy</p>
              <p className="text-label-sm text-ink-secondary">
                {stats.mcqsSolved.toLocaleString()} MCQ{stats.mcqsSolved === 1 ? '' : 's'} solved
              </p>
            </div>
          )}

        </article>

        <article className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card/95 p-4 text-center shadow-sm">
          <div className="flex w-full items-center justify-between">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-lg text-status-emerald">▦</span>
              <h2 className="font-headline text-card-title text-ink-primary">Weekly Progress</h2>
            </div>
            <Link href={ROUTES.practice} aria-label="Open practice" className="text-lg text-ink-secondary no-underline">→</Link>
          </div>
          <span aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-xl bg-warm-pill text-4xl">📅</span>
          <div className="flex flex-col gap-0.5">
            <p className="font-mono font-headline text-metric tabular-nums text-ink-primary">
              {stats.mockSetCount} Mock Set{stats.mockSetCount === 1 ? '' : 's'}
            </p>
            <p className="text-label-sm text-ink-secondary">
              {stats.activeDaysThisWeek} active day{stats.activeDaysThisWeek === 1 ? '' : 's'} in the last 7 days
            </p>
          </div>

        </article>

        <article className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card/95 p-4 text-center shadow-sm">
          <div className="flex w-full items-center justify-between">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-lg text-accent-orange">🔥</span>
              <h2 className="font-headline text-card-title text-ink-primary">Study Streak</h2>
            </div>
            <Link href={ROUTES.practice} aria-label="Open practice" className="text-lg text-ink-secondary no-underline">→</Link>
          </div>
          <span aria-hidden="true" className="flex h-24 w-24 items-center justify-center rounded-xl bg-warm-pill text-4xl">🔥</span>
          <div className="flex flex-col gap-0.5">
            <p className="font-mono font-headline text-metric tabular-nums text-ink-primary">
              {stats.streakDays} Day{stats.streakDays === 1 ? '' : 's'} Active
            </p>
            <p className="text-label-sm text-ink-secondary">
              {stats.streakDays === 0
                ? 'No streak yet — study today to start day 1'
                : 'Keep it going — study today to extend your streak'}
            </p>
          </div>

        </article>
      </section>

      {/* Row 2 */}
      <section aria-label="Study Modules" className="grid gap-4 sm:grid-cols-3">
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card/95 p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="text-lg text-accent-orange">⚡</span>
            <h2 className="font-headline text-card-title text-ink-primary">Next Practice</h2>
          </div>
          {last ? (
            <>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-warm-pill text-3xl">📚</span>
                <div className="flex flex-col gap-0.5">
                  <p className="text-label-md text-ink-primary">{PRACTICE_MODE_LABELS[last.mode as keyof typeof PRACTICE_MODE_LABELS] ?? 'Practice'}</p>
                  <p className="text-label-sm text-ink-secondary">
                    {last.status === 'submitted' || last.status === 'evaluated'
                      ? `Score ${last.score ?? '—'}/${last.maxScore ?? '—'} · ${formatDate(last.submittedAt ?? last.createdAt, timeZone)}`
                      : `${last.status} · started ${formatDate(last.startedAt ?? last.createdAt, timeZone)}`}
                  </p>
                </div>
              </div>
              <Link href={nextHref} className="inline-flex items-center justify-center gap-1 rounded-full border border-warm-border bg-warm-sidebar px-3 py-2 text-label-md text-ink-primary no-underline transition-colors hover:bg-warm-pill">
                <span aria-hidden="true">＋</span><span>{nextLabel}</span>
              </Link>
              {stats.inProgressCount > 0 ? (
                <p className="text-label-sm text-ink-secondary">
                  {stats.inProgressCount} attempt{stats.inProgressCount === 1 ? '' : 's'} in progress
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-warm-pill text-3xl">📚</span>
                <div className="flex flex-col gap-0.5">
                  <p className="text-label-md text-ink-primary">Nothing started yet</p>
                  <p className="text-label-sm text-ink-secondary">0 attempts · upload notes or start your first quiz</p>
                </div>
              </div>
              <Link href={ROUTES.practice} className="inline-flex items-center justify-center gap-1 rounded-full border border-warm-border bg-warm-sidebar px-3 py-2 text-label-md text-ink-primary no-underline transition-colors hover:bg-warm-pill">
                <span aria-hidden="true">＋</span><span>Start your first practice</span>
              </Link>
            </>
          )}
        </article>

        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card/95 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-lg text-accent-indigo">◎</span>
              <h2 className="font-headline text-card-title text-ink-primary">Current Affairs</h2>
            </div>
            <Link href={ROUTES.currentAffairs} className="inline-flex items-center gap-0.5 text-label-sm font-semibold text-ink-primary no-underline hover:underline">
              <span>View All</span><span aria-hidden="true">→</span>
            </Link>
          </div>
          {stats.latestArticle ? (
            <div className="flex flex-col gap-2">
              <p className="text-label-sm text-ink-secondary">
                {stats.latestArticle.sourceName} · {formatDate(stats.latestArticle.publishedAt ?? stats.latestArticle.collectedAt, timeZone)}
              </p>
              <p className="text-label-md leading-snug text-ink-primary">{stats.latestArticle.title}</p>
              <Link href={ROUTES.currentAffairs} className="inline-flex items-center gap-1 self-start rounded-full border border-accent-orange px-3 py-1 text-label-sm font-semibold text-accent-orange no-underline hover:bg-accent-peach/40">
                <span>Explore News</span><span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-label-md leading-snug text-ink-primary">No news collected yet</p>
              <p className="text-label-sm text-ink-secondary">Open Current Affairs to collect the latest brief.</p>
              <Link href={ROUTES.currentAffairs} className="inline-flex items-center gap-1 self-start rounded-full border border-accent-orange px-3 py-1 text-label-sm font-semibold text-accent-orange no-underline hover:bg-accent-peach/40">
                <span>Explore News</span><span aria-hidden="true">→</span>
              </Link>
            </div>
          )}
          <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-accent-orange" />
            <span className="h-2 w-2 rounded-full bg-warm-border" />
            <span className="h-2 w-2 rounded-full bg-warm-border" />
          </div>
        </article>

        <article className="flex flex-col justify-between gap-3 rounded-2xl bg-gradient-to-br from-accent-orange-hover to-accent-orange p-4 text-white shadow-sm">
          <QuickAiBox />
        </article>
      </section>

      {/* Weekly progress */}
      <section aria-label="Weekly progress" className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
        <h2 className="font-headline text-card-title text-ink-primary">Weekly progress</h2>
        <p className="mt-1 text-body-md text-ink-secondary">Questions solved and notes created in the last 7 days.</p>
        {allZero(stats.weeklyQuestions ?? []) && allZero(stats.weeklyNotes ?? []) ? (
          <p className="mt-3 text-body-md text-ink-secondary">No activity yet. Start a quiz or create a note.</p>
        ) : (
          <div className="mt-4 flex items-end gap-2">
            {(stats.weeklyQuestions ?? []).map((q, i) => {
              const n = (stats.weeklyNotes ?? [])[i] ?? 0;
              const max = Math.max(1, ...(stats.weeklyQuestions ?? []), ...(stats.weeklyNotes ?? []));
              const qh = Math.round((q / max) * 80);
              const nh = Math.round((n / max) * 80);
              return (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex items-end gap-0.5">
                    <span className="w-2 rounded-t bg-accent-orange" style={{ height: `${qh}px` }} />
                    <span className="w-2 rounded-t bg-status-emerald" style={{ height: `${nh}px` }} />
                  </div>
                  <span className="text-[10px] text-ink-secondary">{i === 6 ? 'Today' : `-${6 - i}d`}</span>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-2 flex gap-4 text-label-sm text-ink-secondary">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-accent-orange" /> Questions</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded bg-status-emerald" /> Notes</span>
        </div>
      </section>

      {/* Streak calendar */}
      <section aria-label="Streak calendar" className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-card-title text-ink-primary">Streak calendar</h2>
          <p className="text-label-sm text-ink-secondary">
            Current {stats.streakDays} · Best {stats.bestStreak ?? stats.streakDays}
          </p>
        </div>
        <MonthGrid activeDays={new Set(stats.activeDaysThisMonth ?? [])} />
      </section>

      {/* Weak topics */}
      <section aria-label="Weak topics" className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
        <h2 className="font-headline text-card-title text-ink-primary">Weak topics</h2>
        {(stats.weakTopics ?? []).length === 0 ? (
          <p className="mt-2 text-body-md text-ink-secondary">Practice at least 3 questions in a topic to see weak areas.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(stats.weakTopics ?? []).map((topic) => (
              <li key={topic.id} className="flex items-center justify-between gap-3 rounded-xl border border-warm-border bg-warm-sidebar px-3 py-2">
                <div>
                  <p className="text-label-md font-semibold text-ink-primary">{topic.label}</p>
                  <p className="text-label-sm text-ink-secondary">{topic.accuracy}% accuracy</p>
                </div>
                <Link href={ROUTES.practice} className="rounded-full border border-warm-border bg-accent-peach px-3 py-1 text-label-sm font-semibold text-ink-primary no-underline hover:bg-warm-pill">
                  Practice this
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Revise today */}
      <section aria-label="Revise today" className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
        <h2 className="font-headline text-card-title text-ink-primary">Revise today</h2>
        {(stats.reviseNotes ?? []).length === 0 ? (
          <p className="mt-2 text-body-md text-ink-secondary">No notes yet. Create or upload notes to revise.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {(stats.reviseNotes ?? []).map((note) => (
              <li key={note.id}>
                <Link href={`${ROUTES.notes}/${note.id}`} className="text-body-md font-medium text-ink-primary no-underline hover:underline">
                  {note.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Library strip */}
      <section aria-label="Your library" className="rounded-2xl border border-warm-border bg-warm-card/90 px-5 py-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-peach text-accent-orange">☰</span>
            <div className="flex flex-col">
              <h2 className="font-headline text-label-md text-ink-primary">Your library</h2>
              <p className="text-label-sm text-ink-secondary">
                {stats.documentCount} document{stats.documentCount === 1 ? '' : 's'} uploaded · {stats.noteCount} note{stats.noteCount === 1 ? '' : 's'}
                {stats.documentCount === 0 && stats.noteCount === 0 ? ' — upload your first PDF to begin' : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={ROUTES.documents} className="rounded-full border border-warm-border bg-accent-peach px-4 py-2 text-label-md text-ink-primary no-underline transition-colors hover:bg-warm-pill">
              {stats.documentCount === 0 ? 'Upload a document' : 'Open Documents'}
            </Link>
            <Link href={ROUTES.notes} className="rounded-full border border-warm-border bg-warm-sidebar px-4 py-2 text-label-md text-ink-primary no-underline transition-colors hover:bg-warm-pill">
              Open Notes
            </Link>
          </div>
        </div>
      </section>


    </div>
  );
}

function daysUntil(examDate: string | null, now: Date): number | null {
  if (!examDate) return null;
  const target = new Date(`${examDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const diff = target.getTime() - now.getTime();
  return Math.ceil(diff / 86400000);
}

function CountdownCard({ examDate }: { examDate: string | null }) {
  const now = new Date();
  const days = daysUntil(examDate, now);
  return (
    <article className="flex flex-col justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-lg text-accent-orange">⏳</span>
        <h2 className="font-headline text-card-title text-ink-primary">Exam countdown</h2>
      </div>
      {days === null ? (
        <p className="text-body-md text-ink-secondary">Set your exam date in onboarding.</p>
      ) : days < 0 ? (
        <p className="text-body-md text-ink-secondary">Exam date passed. Update it in Settings.</p>
      ) : (
        <div>
          <p className="font-mono font-headline text-metric tabular-nums text-ink-primary">{days}</p>
          <p className="text-label-sm text-ink-secondary">days until your exam</p>
        </div>
      )}
      {examDate ? <p className="text-label-sm text-ink-secondary">Date: {examDate}</p> : null}
    </article>
  );
}

function DailyTargetCard({ target, done }: { target: number; done: number }) {
  const safeTarget = target > 0 ? target : 10;
  const pct = Math.min(100, Math.round((done / safeTarget) * 100));
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dash = (pct / 100) * circumference;
  return (
    <article className="flex flex-col justify-between gap-3 rounded-2xl border border-warm-border bg-warm-card p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-lg text-status-emerald">🎯</span>
        <h2 className="font-headline text-card-title text-ink-primary">Daily target</h2>
      </div>
      <div className="flex items-center gap-4">
        <svg width="90" height="90" viewBox="0 0 90 90" aria-hidden="true">
          <circle cx="45" cy="45" r={radius} fill="none" stroke="#f0dec8" strokeWidth="8" />
          <circle
            cx="45"
            cy="45"
            r={radius}
            fill="none"
            stroke="#c2410c"
            strokeWidth="8"
            strokeDasharray={`${dash} ${circumference - dash}`}
            strokeLinecap="round"
            transform="rotate(-90 45 45)"
          />
          <text x="45" y="50" textAnchor="middle" className="fill-ink-primary text-[14px] font-bold">
            {pct}%
          </text>
        </svg>
        <div>
          <p className="font-mono font-headline text-metric tabular-nums text-ink-primary">{done}/{safeTarget}</p>
          <p className="text-label-sm text-ink-secondary">questions today</p>
        </div>
      </div>
    </article>
  );
}

function allZero(values: number[]): boolean {
  return values.length === 0 || values.every((v) => v === 0);
}

function MonthGrid({ activeDays }: { activeDays: Set<string> }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
  const today = now.getDate();
  return (
    <div className="mt-3 grid grid-cols-7 gap-1">
      {cells.map((day, index) => {
        if (day === null) return <div key={`empty-${index}`} />;
        const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const active = activeDays.has(key);
        return (
          <div
            key={key}
            className={`flex h-8 items-center justify-center rounded-md text-xs font-medium ${
              active ? 'bg-accent-orange text-white' : 'bg-warm-pill text-ink-secondary'
            } ${day === today ? 'ring-2 ring-accent-orange' : ''}`}
          >
            {day}
          </div>
        );
      })}
    </div>
  );
}
