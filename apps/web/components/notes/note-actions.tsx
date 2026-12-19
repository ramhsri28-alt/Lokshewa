'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ROUTES } from '@shared/constants/app';
import { requestJson } from '@/lib/client-api';

/** Generate or regenerate an AI note from the note's source text. */
export function GenerateAiNoteButton({ noteId }: { noteId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setMessage(null);
    const result = await requestJson(`/api/v1/notes/${noteId}/generate`, 'POST');
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setMessage('AI note generated. It still needs review.');
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
      >
        {busy ? 'Generating AI note…' : 'Generate AI note'}
      </button>
      {message ? <span className="text-xs text-slate-700">{message}</span> : null}
    </span>
  );
}

export function DeleteNoteButton({ noteId }: { noteId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function remove() {
    if (
      !window.confirm(
        'Delete this note? Its text and source references are removed. This cannot be undone.',
      )
    ) {
      return;
    }
    setBusy(true);
    const result = await requestJson(`/api/v1/notes/${noteId}`, 'DELETE');
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    router.push(ROUTES.notes);
    router.refresh();
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        className="rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 disabled:opacity-60"
      >
        {busy ? 'Deleting…' : 'Delete note'}
      </button>
      {message ? <span className="text-xs text-red-700">{message}</span> : null}
    </span>
  );
}
