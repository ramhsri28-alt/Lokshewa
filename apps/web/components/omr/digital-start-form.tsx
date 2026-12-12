'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import type { PracticeAttemptView } from '@shared/types/question-bank';

interface PaperOption {
  id: string;
  label?: string;
  code?: string;
  name?: string;
  approvedQuestions: number;
  simulationReady: boolean;
  reason: string;
}

export function DigitalStartForm({
  papers,
  initialPaperId,
}: {
  papers: PaperOption[];
  initialPaperId: string;
}) {
  const router = useRouter();
  const [paperId, setPaperId] = useState(initialPaperId);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function start(mode: 'exam_simulation' | 'subject_test') {
    setBusy(true);
    setMessage(null);
    const body =
      mode === 'exam_simulation'
        ? { mode, paperId }
        : { mode, paperId, subjectId: null as string | null, count: 10, randomizeQuestions: true, randomizeOptions: true, marksPerQuestion: 1, negativeMarks: 0, timeLimitMinutes: null as number | null };
    const result = await requestJson<PracticeAttemptView>('/api/v1/examination/attempts/digital/start', 'POST', body);
    setBusy(false);
    if (!result.ok || !result.data) {
      setMessage(result.message);
      return;
    }
    router.push(`/omr/digital/${result.data.attempt.id}`);
  }

  if (papers.length === 0) {
    return <p className="text-sm text-slate-600">No paper has an approved configuration yet. Digital OMR cannot start.</p>;
  }

  return (
    <section className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
      <label className="block text-sm font-medium text-slate-900">
        Paper
        <select
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          value={paperId}
          onChange={(event) => setPaperId(event.target.value)}
        >
          {papers.map((paper) => (
            <option key={paper.id} value={paper.id}>
              {paper.label ?? paper.name ?? paper.code ?? paper.id} ({paper.approvedQuestions} questions)
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => void start('exam_simulation')}>
          {busy ? 'Starting…' : 'Start full digital OMR'}
        </Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => void start('subject_test')}>
          Start a 10-question digital test
        </Button>
      </div>
      {message ? <p className="text-sm text-red-700">{message}</p> : null}
    </section>
  );
}
