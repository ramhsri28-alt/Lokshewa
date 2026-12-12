'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';

function useSubmit(url: string, method: 'POST' | 'PATCH') {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function send(body: unknown): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    const result = await requestJson(url, method, body);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return false;
    }
    startTransition(() => router.refresh());
    return true;
  }

  return { send, busy, message, router };
}

/** Create a chapter by hand, or confirm a page range for one. */
export function CreateChapterForm({ documentId }: { documentId: string }) {
  const { send, busy, message } = useSubmit(`/api/v1/documents/${documentId}/chapters`, 'POST');
  const [title, setTitle] = useState('');
  const [pageStart, setPageStart] = useState('1');
  const [pageEnd, setPageEnd] = useState('1');

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await send({
      title,
      pageStart: Number(pageStart),
      pageEnd: Number(pageEnd),
    });
    if (ok) setTitle('');
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 grid gap-2 sm:grid-cols-4">
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Chapter title"
        required
        maxLength={200}
        className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
      />
      <input
        value={pageStart}
        onChange={(event) => setPageStart(event.target.value)}
        type="number"
        min={1}
        required
        aria-label="First page"
        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <input
          value={pageEnd}
          onChange={(event) => setPageEnd(event.target.value)}
          type="number"
          min={1}
          required
          aria-label="Last page"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          Add
        </button>
      </div>
      {message ? <p className="text-xs text-red-700 sm:col-span-4">{message}</p> : null}
    </form>
  );
}

/** Rename a chapter or change its page range. */
export function EditChapterForm({
  documentId,
  chapterId,
  title,
  pageStart,
  pageEnd,
}: {
  documentId: string;
  chapterId: string;
  title: string;
  pageStart: number;
  pageEnd: number;
}) {
  const { send, busy, message } = useSubmit(
    `/api/v1/documents/${documentId}/chapters/${chapterId}`,
    'PATCH',
  );
  const [draftTitle, setDraftTitle] = useState(title);
  const [start, setStart] = useState(String(pageStart));
  const [end, setEnd] = useState(String(pageEnd));

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        await send({ title: draftTitle, pageStart: Number(start), pageEnd: Number(end) });
      }}
      className="mt-2 flex flex-wrap items-end gap-2"
    >
      <label className="text-xs text-slate-600">
        Title
        <input
          value={draftTitle}
          onChange={(event) => setDraftTitle(event.target.value)}
          maxLength={200}
          className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <label className="text-xs text-slate-600">
        From
        <input
          value={start}
          onChange={(event) => setStart(event.target.value)}
          type="number"
          min={1}
          className="mt-1 block w-20 rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <label className="text-xs text-slate-600">
        To
        <input
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          type="number"
          min={1}
          className="mt-1 block w-20 rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 disabled:opacity-60"
      >
        Save
      </button>
      {message ? <span className="text-xs text-red-700">{message}</span> : null}
    </form>
  );
}

/** Add a named section inside a chapter. */
export function CreateSectionForm({
  documentId,
  chapterId,
  chapterStart,
  chapterEnd,
}: {
  documentId: string;
  chapterId: string;
  chapterStart: number;
  chapterEnd: number;
}) {
  const { send, busy, message } = useSubmit(
    `/api/v1/documents/${documentId}/chapters/${chapterId}/sections`,
    'POST',
  );
  const [title, setTitle] = useState('');
  const [start, setStart] = useState(String(chapterStart));
  const [end, setEnd] = useState(String(chapterEnd));

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const ok = await send({ title, pageStart: Number(start), pageEnd: Number(end) });
        if (ok) setTitle('');
      }}
      className="mt-2 flex flex-wrap items-end gap-2"
    >
      <label className="text-xs text-slate-600">
        Section
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
          className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <label className="text-xs text-slate-600">
        From
        <input
          value={start}
          onChange={(event) => setStart(event.target.value)}
          type="number"
          min={1}
          className="mt-1 block w-20 rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <label className="text-xs text-slate-600">
        To
        <input
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          type="number"
          min={1}
          className="mt-1 block w-20 rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 disabled:opacity-60"
      >
        Add section
      </button>
      {message ? <span className="text-xs text-red-700">{message}</span> : null}
    </form>
  );
}
