'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { uploadForm } from '@/lib/client-api';
import { LIBRARY_LIMITS } from '@shared/constants/library';

/** Upload one file. The server validates the bytes; this form only sets limits. */
export function UploadForm() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  const maxMb = Math.floor(LIBRARY_LIMITS.fileSizeMaxBytes / (1024 * 1024));

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setMessage('Choose a file first.');
      return;
    }

    setMessage(null);
    setBusy(true);
    const result = await uploadForm<{ id: string }>('/api/v1/documents', form);
    setBusy(false);

    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    fileRef.current!.value = '';
    setMessage('Uploaded. Processing starts in the background.');
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-slate-700">File (PDF, PNG, JPEG or TXT, up to {maxMb} MB)</span>
          <input
            ref={fileRef}
            type="file"
            name="file"
            required
            accept=".pdf,.png,.jpg,.jpeg,.txt,application/pdf,image/png,image/jpeg,text/plain"
            className="mt-1 block w-full text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="text-slate-700">Title (optional)</span>
          <input
            type="text"
            name="title"
            maxLength={LIBRARY_LIMITS.titleMaxLength}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      </div>
      <label className="block text-sm">
        <span className="text-slate-700">Description (optional)</span>
        <input
          type="text"
          name="description"
          maxLength={LIBRARY_LIMITS.descriptionMaxLength}
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy || pending}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? 'Uploading…' : 'Upload document'}
        </button>
        <p className="text-xs text-slate-500">
          The file is stored privately. Only your account can open it.
        </p>
      </div>

      {message ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-sm text-slate-800" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
