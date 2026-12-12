import type { Metadata } from 'next';
import Link from 'next/link';
import { ConfigError } from '@services/config/env';
import { listQuestionsForUser } from '@modules/question-bank';
import { listPapers } from '@services/database/examination-repository';
import { ROUTES } from '@shared/constants/app';
import { QUESTION_DIFFICULTY_LABELS } from '@shared/constants/question-bank';
import { ConfigNotice } from '@/components/ui/config-notice';
import { EmptyState } from '@/components/ui/empty-state';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Review queue' };

export default async function ReviewQueuePage() {
  let user;
  try {
    user = await requireUser(`${ROUTES.questions}/review`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const [questions, papers] = await Promise.all([
    listQuestionsForUser(supabase, user.id, { status: 'needs_review' }),
    listPapers(supabase),
  ]);
  const loadError = questions.error ?? papers.error;
  if (loadError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">The review queue could not load</h1>
        <p className="mt-1">{loadError.message}</p>
      </div>
    );
  }

  const rows = questions.data?.questions ?? [];
  const paperNames = new Map((papers.data ?? []).map((paper) => [paper.id, paper.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Review queue</h1>
          <p className="mt-1 text-sm text-slate-600">
            Read each question, check the source, then approve or reject it. An edited approved
            question returns here automatically.
          </p>
        </div>
        <Link
          href={ROUTES.questions}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
        >
          Question bank
        </Link>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="Nothing waits for review"
          description="Questions appear here when you send a draft, when an approved question is edited, or when a generated candidate is uncertain."
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((question) => (
            <li key={question.id} className="rounded-md border border-slate-200 bg-white p-4">
              <Link
                href={`/questions/${question.id}`}
                className="font-medium text-slate-900 underline-offset-2 hover:underline"
              >
                {question.stem.length > 160 ? `${question.stem.slice(0, 160)}…` : question.stem}
              </Link>
              <p className="mt-1 text-xs text-slate-500">
                {paperNames.get(question.paperId) ?? 'Paper not found'} ·{' '}
                {QUESTION_DIFFICULTY_LABELS[question.difficulty]} ·{' '}
                {question.origin === 'generated' ? 'generated' : 'written by hand'} ·{' '}
                {question.sourceDocumentId ? 'source recorded' : 'unsourced'} · v
                {question.currentVersion}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
