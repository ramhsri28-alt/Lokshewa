import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfigError } from '@services/config/env';
import { loadPracticeResult } from '@modules/question-bank/practice-service';
import { ConfigNotice } from '@/components/ui/config-notice';
import { requireUser } from '@/lib/auth/require-user';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Digital OMR result' };

function formatDate(value: string | null): string {
  if (!value) return 'Not recorded';
  return new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kathmandu' });
}

export default async function DigitalResultPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  let user;
  try {
    user = await requireUser(`/omr/digital/${attemptId}/result`);
  } catch (error) {
    if (error instanceof ConfigError) return <ConfigNotice />;
    throw error;
  }
  const supabase = await createServerSupabaseClient();
  const result = await loadPracticeResult(supabase, user.id, attemptId);
  if (result.error) {
    if (result.error.code === 'not_found') notFound();
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        <h1 className="text-base font-semibold">This result could not load</h1>
        <p className="mt-1">{result.error.message}</p>
      </div>
    );
  }
  const view = result.data!;
  const byReference = new Map(view.rows.map((row) => [row.questionReference, row]));
  const timeUsedMinutes =
    view.attempt.startedAt && view.attempt.submittedAt
      ? Math.max(1, Math.round((new Date(view.attempt.submittedAt).getTime() - new Date(view.attempt.startedAt).getTime()) / 60000))
      : null;
  const mistakes = view.questions.filter((question) => {
    const row = byReference.get(question.questionReference);
    return Boolean(row && row.answered && !row.isCorrect);
  });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">Digital OMR · submitted {formatDate(view.attempt.submittedAt)}</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Result</h1>
        </div>
        <Link className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900" href="/omr">OMR home</Link>
      </div>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Score', `${view.score.score} / ${view.score.maxScore}`],
          ['Correct', String(view.score.correct)],
          ['Wrong', String(view.score.wrong)],
          ['Unanswered', String(view.score.unanswered)],
          ['Result', view.score.passed === null ? 'No pass mark' : view.score.passed ? 'Passed' : 'Not passed'],
          ['Time used', timeUsedMinutes === null ? 'Not recorded' : `${timeUsedMinutes} min`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </section>
      <section className="space-y-3">
        {view.questions.map((question) => {
          const row = byReference.get(question.questionReference);
          return (
            <article key={question.id} className="rounded-md border border-slate-200 bg-white p-4 text-sm">
              <p className="font-medium text-slate-900">{question.position}. {question.snapshot.stem}</p>
              <p className="mt-1 text-slate-600">
                Your answer: {question.selectedOptions?.join(', ') || 'No answer'} · Correct: {row?.correctPositions.join(', ') || '—'} ·{' '}
                {row ? (row.isCorrect ? 'Correct' : row.answered ? 'Wrong' : 'Unanswered') : 'Not graded'}
              </p>
              {view.explanations[question.questionReference] ? <p className="mt-1 text-xs text-slate-500">{view.explanations[question.questionReference]}</p> : null}
            </article>
          );
        })}
      </section>
      {mistakes.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Review mistakes</h2>
          <ul className="space-y-2">
            {mistakes.map((question) => {
              const row = byReference.get(question.questionReference);
              return (
                <li key={question.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                  <p className="font-medium text-slate-900">{question.position}. {question.snapshot.stem}</p>
                  <p className="mt-1 text-slate-600">
                    Your answer: {question.selectedOptions?.join(', ') || 'No answer'} · Correct: {row?.correctPositions.join(', ') || '—'}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
