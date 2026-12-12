import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { practiceOverview } from '@modules/question-bank';
import { listSyllabusTree } from '@services/database/examination-repository';
import { ROUTES } from '@shared/constants/app';
import { PAPER_LABELS } from '@shared/constants/examination';
import type { PaperCode } from '@shared/types/examination';
import { PRACTICE_MODE_LABELS } from '@shared/constants/question-bank';
import { PracticeSetup } from '@/components/practice/setup-form';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Practice' };

function formatDate(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

export default async function PracticePage() {
  let user;
  try {
    user = await requireUser(ROUTES.practice);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [overview, tree] = await Promise.all([
    practiceOverview(supabase, user.id),
    listSyllabusTree(supabase),
  ]);

  const loadError = overview.error ?? tree.error;
  if (loadError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">Practice could not load</h1>
        <p className="mt-1">{loadError.message}</p>
        <p className="mt-2 text-xs">The question-bank migration may not be applied yet.</p>
      </div>
    );
  }

  const data = overview.data!;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Practice</h1>
          <p className="mt-1 text-sm text-slate-600">
            Three modes over the same approved questions. Only approved questions appear here.
            Negative marking is your own setting, never an official value.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ROUTES.questions}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Question bank
          </Link>
          <Link
            href={ROUTES.examination}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Examination
          </Link>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Start a session</h2>
        <PracticeSetup
          papers={data.papers.map((paper) => ({
            id: paper.id,
            label: `${PAPER_LABELS[paper.code as PaperCode]} · ${paper.name}`,
            approvedQuestions: paper.approvedQuestions,
            simulationReady: paper.simulationReady,
            reason: paper.reason,
          }))}
          syllabus={tree.data ?? []}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Readiness</h2>
        <ul className="space-y-2">
          {data.papers.map((paper) => (
            <li key={paper.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
              <p className="font-medium text-slate-900">
                {PAPER_LABELS[paper.code as PaperCode]} · {paper.approvedQuestions} approved question
                {paper.approvedQuestions === 1 ? '' : 's'}
              </p>
              <p className="text-xs text-slate-600">
                Simulation: {paper.simulationReady ? 'ready' : 'not ready'} — {paper.reason}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Past attempts</h2>
        {data.attempts.length === 0 ? (
          <EmptyState
            title="No attempt yet"
            description="Start a topic practice, a subject test or a full simulation. Each attempt keeps the exact question versions it used."
          />
        ) : (
          <ul className="space-y-2">
            {data.attempts.map((attempt) => (
              <li
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white p-3 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">
                    {PRACTICE_MODE_LABELS[attempt.mode]} · {attempt.status}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(attempt.createdAt)} · score{' '}
                    {attempt.score === null ? '—' : attempt.score} /{' '}
                    {attempt.maxScore === null ? '—' : attempt.maxScore}
                  </p>
                </div>
                <div className="flex gap-2">
                  {attempt.status === 'submitted' || attempt.status === 'evaluated' ? (
                    <Link
                      href={`/practice/${attempt.id}/result`}
                      className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-900 no-underline"
                    >
                      Result
                    </Link>
                  ) : attempt.status === 'in_progress' || attempt.status === 'draft' ? (
                    <Link
                      href={`/practice/${attempt.id}`}
                      className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-900 no-underline"
                    >
                      Continue
                    </Link>
                  ) : (
                    <span className="text-xs text-slate-500">Closed</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
