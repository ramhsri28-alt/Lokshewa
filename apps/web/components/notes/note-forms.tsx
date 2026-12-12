'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import { NOTE_KINDS, NOTE_KIND_LABELS } from '@shared/constants/library';

function parsePageNumbers(value: string): number[] {
  return [
    ...new Set(
      value
        .split(/[,\s]+/)
        .map((part) => Number(part.trim()))
        .filter((page) => Number.isInteger(page) && page > 0),
    ),
  ].sort((a, b) => a - b);
}

/** Create a note by hand, with optional page references. */
export function NoteCreateForm({
  documentId,
  chapterId,
}: {
  documentId: string;
  chapterId?: string | null;
}) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<string>('freeform');
  const [pages, setPages] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sourcePages = parsePageNumbers(pages).map((pageNumber) => ({
      pageNumber,
      chapterId: chapterId ?? null,
      excerpt: null,
    }));

    if (sourcePages.length === 0) {
      setMessage('Give at least one source page for a note about this document.');
      return;
    }

    setBusy(true);
    setMessage(null);
    const result = await requestJson<{ id: string }>('/api/v1/notes', 'POST', {
      documentId,
      chapterId: chapterId ?? null,
      kind,
      title,
      body,
      language: 'ne',
      generationSource: 'manual',
      sourcePages,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setTitle('');
    setBody('');
    setPages('');
    setMessage('Note saved as a draft.');
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Note title"
          required
          maxLength={200}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <select
          value={kind}
          onChange={(event) => setKind(event.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          aria-label="Note kind"
        >
          {NOTE_KINDS.map((option) => (
            <option key={option} value={option}>
              {NOTE_KIND_LABELS[option]}
            </option>
          ))}
        </select>
      </div>
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        rows={5}
        placeholder="Write the note in Nepali. Keep English technical terms where they are clearer."
        className="w-full rounded-md border border-slate-300 p-2 text-sm"
      />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-600">
          Source pages (for example 2, 3, 7)
          <input
            value={pages}
            onChange={(event) => setPages(event.target.value)}
            placeholder="2, 3, 7"
            className="mt-1 block w-40 rounded-md border border-slate-300 px-2 py-1 text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save draft note'}
        </button>
      </div>
      {message ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-sm text-slate-800" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}

/** Edit a note. An approved note is read-only; a revision copy is the way to change it. */
export function NoteEditor({
  noteId,
  title,
  body,
  language,
  editable,
}: {
  noteId: string;
  title: string;
  body: string;
  language: string;
  editable: boolean;
}) {
  const router = useRouter();
  const [draftTitle, setDraftTitle] = useState(title);
  const [draftBody, setDraftBody] = useState(body);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  if (!editable) {
    return (
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        <pre className="whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-800">{body}</pre>
        <p className="text-xs text-slate-500">
          This note is approved and read-only. Create a new revision to change it.
        </p>
      </div>
    );
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    const result = await requestJson(`/api/v1/notes/${noteId}`, 'PATCH', {
      title: draftTitle,
      body: draftBody,
      language,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setMessage('Saved.');
    startTransition(() => router.refresh());
  }

  return (
    <div className="space-y-2">
      <input
        value={draftTitle}
        onChange={(event) => setDraftTitle(event.target.value)}
        maxLength={200}
        aria-label="Note title"
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-base font-medium"
      />
      <textarea
        value={draftBody}
        onChange={(event) => setDraftBody(event.target.value)}
        rows={16}
        aria-label="Note body"
        className="w-full rounded-md border border-slate-300 p-3 text-sm"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save note'}
        </button>
        <span className="text-xs text-slate-500">
          An edit to generated text sends it back to review.
        </span>
      </div>
      {message ? <p className="text-sm text-slate-700">{message}</p> : null}
    </div>
  );
}
