'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';

/** Correct the extracted text of one page. The original page reference stays. */
export function PageEditor({
  documentId,
  pageNumber,
  text,
}: {
  documentId: string;
  pageNumber: number;
  text: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(text);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  async function save() {
    setBusy(true);
    setMessage(null);
    const result = await requestJson(
      `/api/v1/documents/${documentId}/pages/${pageNumber}`,
      'PATCH',
      { textContent: value },
    );
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setEditing(false);
    startTransition(() => router.refresh());
  }

  return (
    <div className="mt-1">
      {editing ? (
        <div className="space-y-2">
          <textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            rows={8}
            className="w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
            aria-label={`Text of page ${pageNumber}`}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={save}
              disabled={busy}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save correction'}
            </button>
            <button
              type="button"
              onClick={() => {
                setValue(text);
                setEditing(false);
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-500">
            A saved correction is marked as edited by hand and no longer needs review.
          </p>
          {message ? <p className="text-xs text-red-700">{message}</p> : null}
        </div>
      ) : (
        <>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-xs text-slate-800">
            {value.trim().length > 0 ? value : 'No text on this page.'}
          </pre>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="mt-1 text-xs font-medium text-slate-700 underline"
          >
            Edit this page text
          </button>
        </>
      )}
    </div>
  );
}
