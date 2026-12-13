'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson, uploadForm } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import type { PrintedOverview } from '@modules/omr/printed-service';
import type { PracticeResultView } from '@shared/types/question-bank';

const STATUS_LABEL: Record<string, string> = {
  clear: 'One clear mark',
  empty: 'No mark',
  multiple: 'More than one mark',
  uncertain: 'Uncertain mark',
  out_of_range: 'Mark outside the options',
};

export function PrintedWorkspace({ initial, attemptId }: { initial: PrintedOverview; attemptId: string }) {
  const router = useRouter();
  const [overview, setOverview] = useState<PrintedOverview>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [page, setPage] = useState('1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [result, setResult] = useState<PracticeResultView | null>(initial.result);

  async function downloadPdf() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/v1/examination/attempts/printed/${attemptId}/pdf`, { method: 'POST' });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        setMessage(payload?.error?.message ?? 'PDF download failed.');
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `omr-${attemptId}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      router.refresh();
    } catch {
      setMessage('PDF download failed.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadScan() {
    if (!file) {
      setMessage('Choose a scanned image file first.');
      return;
    }
    setBusy(true);
    setMessage(null);
    const form = new FormData();
    form.set('file', file);
    form.set('expectedPage', page);
    const uploaded = await uploadForm<PrintedOverview>(`/api/v1/examination/attempts/printed/${attemptId}/upload`, form);
    setBusy(false);
    if (!uploaded.ok || !uploaded.data) {
      setMessage(uploaded.message);
      return;
    }
    setOverview(uploaded.data);
    setMessage('Scan read. Review each row below, then correct any uncertain mark.');
  }

  async function correctRow(position: number) {
    const scan = overview.scans[overview.scans.length - 1];
    if (!scan) {
      setMessage('Upload a scan first.');
      return;
    }
    const row = overview.rows.find((entry) => entry.position === position);
    const choice = choices[position];
    if (!row) return;
    let action: 'accept' | 'correct' | 'invalidate' | 'unanswered' = 'correct';
    let correctedOption: number | null = null;
    if (choice === '__accept') {
      action = 'accept';
      correctedOption = row.detectedOption;
    } else if (choice === '__none') {
      action = 'unanswered';
    } else if (choice === '__invalidate') {
      action = 'invalidate';
    } else if (choice) {
      correctedOption = Number(choice);
    } else {
      setMessage('Choose an option for this question first.');
      return;
    }
    setBusy(true);
    setMessage(null);
    const saved = await requestJson<PrintedOverview>(`/api/v1/examination/attempts/printed/${attemptId}/corrections`, 'POST', {
      scanId: scan.id,
      questionPosition: position,
      correctedOption,
      action,
      note: null,
    });
    setBusy(false);
    if (!saved.ok || !saved.data) {
      setMessage(saved.message);
      return;
    }
    setOverview(saved.data);
    setMessage(`Question ${position} saved.`);
  }

  async function evaluate() {
    setBusy(true);
    setMessage(null);
    const graded = await requestJson<PracticeResultView>(`/api/v1/examination/attempts/printed/${attemptId}/evaluate`, 'POST');
    setBusy(false);
    if (!graded.ok || !graded.data) {
      setMessage(graded.message);
      return;
    }
    setResult(graded.data);
    router.refresh();
  }

  const evaluated = overview.evaluated || result !== null;

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">1. Print the sheet</h2>
        <p className="text-sm text-slate-600">
          Print the PDF at 100% scale on A4. Fill one bubble fully per question. Keep all four
          corner markers visible in the scan.
        </p>
        <Button type="button" onClick={() => void downloadPdf()} disabled={busy}>
          {busy ? 'Working…' : 'Download printable PDF'}
        </Button>
        <p className="text-xs text-slate-500">
          {overview.sheet ? `Sheet token ${overview.sheet.sheetToken} · ${overview.sheet.pageCount} page(s)` : 'No sheet generated yet.'}
        </p>
      </section>

      <section className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">2. Upload a scan</h2>
        <label className="block text-sm font-medium text-slate-900">
          Scan image (PNG or JPEG)
          <input
            className="mt-1 block w-full text-sm"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            capture="environment"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <span className="mt-1 block text-xs text-slate-500">
            On a phone this opens the camera to photograph the sheet; on a computer it
            chooses an existing scan file. If no camera is available, use the file option
            instead — the scan is read the same way either way.
          </span>
        </label>
        <label className="block text-sm font-medium text-slate-900">
          Page number on this sheet
          <input
            className="mt-1 block w-32 rounded-md border border-slate-300 px-3 py-2 text-sm"
            type="number"
            min="1"
            value={page}
            onChange={(event) => setPage(event.target.value)}
          />
        </label>
        {file ? <p className="text-xs text-slate-500">{file.name} · {(file.size / 1024).toFixed(0)} KB</p> : null}
        <Button type="button" onClick={() => void uploadScan()} disabled={busy || !file}>
          Read this scan
        </Button>
      </section>

      <section className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">3. Review and correct</h2>
        {overview.blockedReasons.length > 0 && !evaluated ? (
          <p className="text-sm text-amber-800">{overview.blockedReasons.join(' ')}</p>
        ) : null}
        {overview.rows.length === 0 ? (
          <p className="text-sm text-slate-600">No scan has been read yet.</p>
        ) : (
          <ul className="space-y-2">
            {overview.rows.map((row) => (
              <li key={row.position} className="rounded-md border border-slate-200 p-3 text-sm">
                <p className="font-medium text-slate-900">
                  Q{row.position} · {STATUS_LABEL[row.status] ?? row.status}
                  {row.correction ? ' · corrected manually' : ''}
                </p>
                <p className="mt-1 text-slate-600">
                  Machine read: {row.detectedOption === null ? 'no clear option' : `option ${row.detectedOption}`} · Final:{' '}
                  {row.finalOption === null ? 'unanswered' : `option ${row.finalOption}`} · Confidence {row.confidence.toFixed(2)}
                </p>
                {row.reason ? <p className="mt-1 text-xs text-slate-500">{row.reason}</p> : null}
                {!evaluated ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      className="rounded-md border border-slate-300 px-2 py-1 text-sm"
                      value={choices[row.position] ?? ''}
                      onChange={(event) => setChoices({ ...choices, [row.position]: event.target.value })}
                      aria-label={`Correction for question ${row.position}`}
                    >
                      <option value="">Choose correction…</option>
                      {row.detectedOption !== null ? <option value="__accept">Keep machine read (option {row.detectedOption})</option> : null}
                      <option value="__none">Mark unanswered</option>
                      <option value="__invalidate">Invalidate this question</option>
                      {Array.from({ length: row.optionCount }, (_, index) => index + 1).map((option) => (
                        <option key={option} value={String(option)}>Set to option {option}</option>
                      ))}
                    </select>
                    <Button type="button" variant="secondary" disabled={busy} onClick={() => void correctRow(row.position)}>
                      Save correction
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">4. Evaluate</h2>
        <p className="text-sm text-slate-600">
          Evaluation uses the machine read plus your corrections, graded with the frozen
          examination configuration for this attempt.
        </p>
        {!evaluated ? (
          <Button type="button" onClick={() => void evaluate()} disabled={busy || !overview.readyToEvaluate}>
            Evaluate now
          </Button>
        ) : null}
        {result ? (
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-slate-900">
              Score {result.score.score} / {result.score.maxScore} · Correct {result.score.correct} · Wrong {result.score.wrong} · Unanswered {result.score.unanswered}
            </p>
            <ul className="space-y-1">
              {result.questions.map((question, index) => {
                const row = result.rows[index];
                return (
                  <li key={question.id} className="text-slate-700">
                    Q{question.position}. Your answer: {question.selectedOptions?.join(', ') || 'none'} · Correct:{' '}
                    {row?.correctPositions.join(', ') || '—'} · {row?.isCorrect ? 'Correct' : row?.answered ? 'Wrong' : 'Unanswered'}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </section>

      {message ? <p className="text-sm text-red-700" role="status">{message}</p> : null}
    </div>
  );
}
