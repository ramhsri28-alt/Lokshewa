'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import { PRACTICE_MODE_LABELS } from '@shared/constants/question-bank';
import type { PracticeAttemptView } from '@shared/types/question-bank';

interface Feedback {
  isCorrect: boolean;
  correctPositions: number[];
  explanation: string | null;
}

function formatRemaining(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * The test-taking screen for all three modes.
 *
 * Every change is saved to the server. A topic practice checks one answer at a
 * time; a subject test and a simulation never show a key before submission.
 */
export function PracticeRunner({ view }: { view: PracticeAttemptView }) {
  const router = useRouter();
  const { attempt, rules, questions, expiresAt } = view;
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const question of questions) {
      const selected = question.selectedOptions?.[0];
      if (selected) initial[question.questionReference] = selected;
    }
    return initial;
  });
  const [marked, setMarked] = useState<string[]>(() =>
    questions.filter((question) => question.markedForReview).map((question) => question.questionReference),
  );
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(() =>
    expiresAt ? Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000)) : null,
  );
  const submittedRef = useRef(false);

  const current = questions[index];

  const save = useCallback(
    async (reference: string, selectedOptions: string[], markedForReview: boolean) => {
      const question = questions.find((row) => row.questionReference === reference);
      if (!question) return;
      const result = await requestJson(`/api/v1/practice/${attempt.id}/answers`, 'PATCH', {
        answers: [
          {
            questionReference: reference,
            position: question.position,
            selectedOptions,
            markedForReview,
          },
        ],
      });
      if (!result.ok) setMessage(result.message);
    },
    [attempt.id, questions],
  );

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setBusy(true);
    const result = await requestJson(`/api/v1/practice/${attempt.id}/submit`, 'POST');
    setBusy(false);
    if (!result.ok) {
      submittedRef.current = false;
      setMessage(result.message);
      return;
    }
    router.push(`/practice/${attempt.id}/result`);
  }, [attempt.id, router]);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(
        0,
        Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000),
      );
      setRemaining(seconds);
      if (seconds === 0) void submit();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, submit]);

  if (!current) {
    return <p className="text-sm text-slate-600">This attempt has no questions.</p>;
  }

  const selected = answers[current.questionReference] ?? null;
  const isMarked = marked.includes(current.questionReference);
  const answeredCount = Object.keys(answers).length;
  const currentFeedback = feedback[current.questionReference] ?? null;

  function choose(position: number) {
    const value = String(position);
    setAnswers({ ...answers, [current!.questionReference]: value });
    void save(current!.questionReference, [value], marked.includes(current!.questionReference));
  }

  function toggleMark() {
    const next = isMarked
      ? marked.filter((reference) => reference !== current!.questionReference)
      : [...marked, current!.questionReference];
    setMarked(next);
    const value = answers[current!.questionReference];
    void save(current!.questionReference, value ? [value] : [], next.includes(current!.questionReference));
  }

  async function check() {
    if (!current || !selected) return;
    setBusy(true);
    setMessage(null);
    const result = await requestJson<Feedback & { answered: boolean }>(
      `/api/v1/practice/${attempt.id}/check`,
      'POST',
      { questionReference: current.questionReference },
    );
    setBusy(false);
    if (!result.ok || !result.data) {
      setMessage(result.message);
      return;
    }
    setFeedback({ ...feedback, [current.questionReference]: result.data });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {PRACTICE_MODE_LABELS[attempt.mode]} · question {index + 1} of {questions.length}
          </p>
          <p className="text-xs text-slate-500">
            {answeredCount} answered · {marked.length} marked · {rules.marksPerQuestion} mark per
            question · penalty {rules.negativeMarksPerWrongAnswer}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {remaining !== null ? (
            <p
              className={`rounded-md border px-3 py-1 text-sm font-medium ${
                remaining <= 60
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-slate-300 bg-slate-50 text-slate-800'
              }`}
            >
              Time left {formatRemaining(remaining)}
            </p>
          ) : null}
          <Button type="button" onClick={() => setConfirmOpen(true)} disabled={busy}>
            Submit
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-900">{current.snapshot.stem}</p>
          <ul className="space-y-2">
            {current.snapshot.options.map((option) => {
              const isSelected = selected === String(option.position);
              const correct = currentFeedback?.correctPositions.includes(option.position) ?? false;
              return (
                <li key={option.position}>
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm ${
                      correct
                        ? 'border-emerald-400 bg-emerald-50'
                        : isSelected
                          ? 'border-slate-900 bg-slate-50'
                          : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="answer"
                      checked={isSelected}
                      onChange={() => choose(option.position)}
                    />
                    <span>{option.text}</span>
                  </label>
                </li>
              );
            })}
          </ul>

          {currentFeedback ? (
            <div
              className={`rounded-md border p-3 text-sm ${
                currentFeedback.isCorrect
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-red-300 bg-red-50 text-red-900'
              }`}
            >
              <p className="font-medium">
                {currentFeedback.isCorrect ? 'Correct' : 'Not correct'} · correct option:{' '}
                {currentFeedback.correctPositions.join(', ')}
              </p>
              {currentFeedback.explanation ? (
                <p className="mt-1 text-xs">{currentFeedback.explanation}</p>
              ) : (
                <p className="mt-1 text-xs">No explanation recorded.</p>
              )}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIndex(Math.max(0, index - 1))}
              disabled={index === 0}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIndex(Math.min(questions.length - 1, index + 1))}
              disabled={index === questions.length - 1}
            >
              Next
            </Button>
            <Button type="button" variant="secondary" onClick={toggleMark}>
              {isMarked ? 'Unmark' : 'Mark for review'}
            </Button>
            {rules.immediateFeedback ? (
              <Button type="button" onClick={check} disabled={busy || !selected}>
                Check answer
              </Button>
            ) : null}
          </div>

          {message ? <p className="text-sm text-red-700">{message}</p> : null}
          {!rules.immediateFeedback ? (
            <p className="text-xs text-slate-500">
              The correct answers and explanations are shown only after you submit.
            </p>
          ) : null}
        </section>

        <section className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
          <h2 className="text-sm font-semibold text-slate-900">Question palette</h2>
          <div className="grid grid-cols-6 gap-1">
            {questions.map((question, position) => {
              const isAnswered = answers[question.questionReference] !== undefined;
              const isFlagged = marked.includes(question.questionReference);
              return (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => setIndex(position)}
                  className={`rounded-md border px-1 py-1 text-xs font-medium ${
                    position === index
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : isFlagged
                        ? 'border-amber-400 bg-amber-100 text-amber-900'
                        : isAnswered
                          ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                          : 'border-slate-300 bg-white text-slate-700'
                  }`}
                  aria-label={`Question ${position + 1}`}
                >
                  {position + 1}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">
            Green: answered. Amber: marked. Dark: current. Unanswered questions lose no marks.
          </p>
        </section>
      </div>

      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-md bg-white p-4">
            <h2 className="text-base font-semibold text-slate-900">Submit this attempt?</h2>
            <p className="text-sm text-slate-600">
              {answeredCount} of {questions.length} answered. You cannot change an answer after
              submission, and you cannot submit twice.
            </p>
            <div className="flex gap-2">
              <Button type="button" onClick={submit} disabled={busy}>
                {busy ? 'Submitting…' : 'Submit and see the result'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmOpen(false)}
                disabled={busy}
              >
                Keep working
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
