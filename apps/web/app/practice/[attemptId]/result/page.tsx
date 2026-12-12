import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { loadPracticeResult } from '@modules/question-bank';
import { ROUTES } from '@shared/constants/app';
import { PRACTICE_MODE_LABELS } from '@shared/constants/question-bank';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Practice result' };

function formatDate(value: string | null): string {
  if (!value) return 'Not recorded';
  return new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  });
}

export default async function PracticeResultPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;

  let user;
  try {
    user = await requireUser(`${ROUTES.practice}/${attemptId}/result`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }

  const supabase = await createServerSupabaseClient();
  const result = await loadPracticeResult(supabase, user.id, attemptId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-gray-300 bg-gray-50 p-4 text-sm">
        <h1 className="text-base font-semibold">This result could not load</h1>
        <p className="mt-1">{result.error.message}</p>
        <p className="mt-2 text-xs">
          A result is available only after the attempt is submitted.
        </p>
      </div>
    );
  }

  const view = result.data!;
  const byReference = new Map(view.rows.map((row) => [row.questionReference, row]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {PRACTICE_MODE_LABELS[view.attempt.mode]} · submitted{' '}
            {formatDate(view.attempt.submittedAt)}
            {view.attempt.durationSeconds !== null
              ? ` · ${Math.round(view.attempt.durationSeconds / 60)} min`
              : ''}
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Result</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={ROUTES.practice}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Practice home
          </Link>
          <Link
            href={ROUTES.questions}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 no-underline"
          >
            Question bank
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: 'Score', value: `${view.score.score}` },
          { label: 'Maximum', value: `${view.score.maxScore}` },
          { label: 'Correct', value: `${view.score.correct}` },
          { label: 'Wrong', value: `${view.score.wrong}` },
          { label: 'Unanswered', value: `${view.score.unanswered}` },
        ].map((item) => (
          <div key={item.label} className="rounded-md border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className="text-xl font-semibold text-slate-900">{item.value}</p>
          </div>
        ))}
      </section>

      <p className="text-sm text-slate-600">
        Marking: {view.rules.marksPerQuestion} mark per question, penalty{' '}
        {view.rules.negativeMarksPerWrongAnswer} per wrong answer, unanswered not penalised.
        {view.rules.rulesSource === 'configuration'
          ? ' These values come from the approved examination configuration frozen on this attempt.'
          : ' These are your own practice settings, not official values.'}
        {view.score.isNegative ? ' The raw score is below zero; no floor was applied.' : ''}
        {view.score.passingMarks !== null
          ? ` Passing mark: ${view.score.passingMarks} (${view.score.passed ? 'passed' : 'not passed'}).`
          : ' No passing mark is recorded, so pass or fail is not claimed.'}
      </p>

      <section className="space-y-3">
        {view.questions.map((question) => {
          const row = byReference.get(question.questionReference);
          const sources = view.sources[question.questionReference] ?? [];
          return (
            <article key={question.id} className="space-y-2 rounded-md border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm text-slate-900">
                  {question.position}. {question.snapshot.stem}
                </p>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    !row || !row.answered
                      ? 'border-slate-300 bg-slate-50 text-slate-700'
                      : row.isCorrect
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-red-300 bg-red-50 text-red-900'
                  }`}
                >
                  {!row || !row.answered ? 'Unanswered' : row.isCorrect ? 'Correct' : 'Wrong'}
                  {row ? ` · ${row.awardedMarks}` : ''}
                </span>
              </div>
              <ul className="space-y-1 text-sm">
                {question.snapshot.options.map((option) => {
                  const chosen = row?.selectedOptions.includes(String(option.position)) ?? false;
                  const correct = row?.correctPositions.includes(option.position) ?? false;
                  return (
                    <li
                      key={option.position}
                      className={
                        correct
                          ? 'font-medium text-emerald-800'
                          : chosen
                            ? 'text-red-800'
                            : 'text-slate-600'
                      }
                    >
                      {option.position}. {option.text}
                      {correct ? ' — correct' : ''}
                      {chosen ? ' — your answer' : ''}
                    </li>
                  );
                })}
              </ul>
              {view.explanations[question.questionReference] ? (
                <p className="text-xs text-slate-600">
                  Explanation: {view.explanations[question.questionReference]}
                </p>
              ) : (
                <p className="text-xs text-slate-500">No explanation recorded.</p>
              )}
              {sources.length === 0 ? (
                <p className="text-xs text-amber-700">No source recorded for this question.</p>
              ) : (
                <p className="text-xs text-slate-500">
                  Source:{' '}
                  {sources
                    .map((source) =>
                      source.sourceType === 'document'
                        ? `document page ${source.pageNumber ?? '—'}${
                            source.pageEnd ? `–${source.pageEnd}` : ''
                          }`
                        : source.sourceType === 'manual'
                          ? 'manual reference'
                          : 'other reference',
                    )
                    .join('; ')}
                  {sources.some((source) => source.verificationStatus === 'original_deleted')
                    ? ' · original file deleted, direct check not possible'
                    : ''}
                </p>
              )}
            </article>
          );
        })}
      </section>

      <p className="text-xs text-slate-500">
        This result is frozen. The attempt keeps the exact question versions it used, even if a
        question is edited or archived later.
      </p>
    </div>
  );
}
