'use client';

import { useEffect, useState } from 'react';

type Question = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export function DailyQuiz() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch('/api/v1/current-affairs/daily-quiz');
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.data?.quiz?.questions) {
          setError(payload?.error?.message ?? 'Could not load the quiz.');
          return;
        }
        if (active) setQuestions(payload.data.quiz.questions);
      } catch {
        if (active) setError('Could not load the quiz.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <p className="text-body-md text-ink-secondary">Loading quiz...</p>;
  if (error) return <p className="text-body-md text-red-700">{error}</p>;
  if (questions.length === 0) return <p className="text-body-md text-ink-secondary">No quiz available.</p>;

  const score = submitted
    ? questions.reduce((sum, q, i) => sum + (answers[i] === q.correctIndex ? 1 : 0), 0)
    : 0;

  return (
    <section className="rounded-2xl border border-warm-border bg-warm-card p-5 shadow-sm">
      <h2 className="font-headline text-card-title text-ink-primary">Daily quiz (5 questions)</h2>
      <p className="mt-1 text-body-md text-ink-secondary">Made from today&apos;s news briefs.</p>
      <div className="mt-4 space-y-4">
        {questions.map((q, qi) => (
          <div key={qi} className="rounded-xl border border-warm-border bg-warm-sidebar p-3">
            <p className="text-body-md font-medium text-ink-primary">{qi + 1}. {q.question}</p>
            <div className="mt-2 space-y-1">
              {q.options.map((opt, oi) => {
                const selected = answers[qi] === oi;
                const correct = submitted && oi === q.correctIndex;
                const wrong = submitted && selected && oi !== q.correctIndex;
                return (
                  <label
                    key={oi}
                    className={`flex items-center gap-2 rounded-md px-2 py-1 text-body-md ${
                      correct ? 'bg-emerald-50 text-emerald-900' : wrong ? 'bg-red-50 text-red-900' : 'text-ink-primary'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`q-${qi}`}
                      disabled={submitted}
                      checked={selected}
                      onChange={() => setAnswers((prev) => ({ ...prev, [qi]: oi }))}
                    />
                    {opt}
                  </label>
                );
              })}
            </div>
            {submitted ? (
              <p className="mt-2 text-label-sm text-ink-secondary">{q.explanation}</p>
            ) : null}
          </div>
        ))}
      </div>
      {!submitted ? (
        <button
          type="button"
          onClick={() => setSubmitted(true)}
          className="mt-4 rounded-full bg-accent-orange px-5 py-2 text-label-md font-semibold text-white"
        >
          Submit
        </button>
      ) : (
        <p className="mt-4 text-body-md font-semibold text-ink-primary">
          Score: {score} / {questions.length}
        </p>
      )}
    </section>
  );
}
