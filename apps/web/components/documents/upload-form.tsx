'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LIBRARY_LIMITS } from '@shared/constants/library';

type FileStatus = 'pending' | 'uploading' | 'processing' | 'complete' | 'failed';

interface SelectedFile {
  id: string;
  file: File;
  topicOverride: string;
  status: FileStatus;
  progress: number;
  documentId: string | null;
  message: string | null;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeId(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

export function UploadForm() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<SelectedFile[]>([]);
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [storage, setStorage] = useState<{ originalBytes: number; quotaBytes: number } | null>(null);

  const maxMb = Math.floor(LIBRARY_LIMITS.fileSizeMaxBytes / (1024 * 1024));

  async function loadStorage() {
    try {
      const response = await fetch('/api/v1/documents', { credentials: 'same-origin' });
      if (!response.ok) return;
      const json = (await response.json()) as { data?: { storage?: { originalBytes: number; quotaBytes: number } } };
      if (json.data?.storage) setStorage(json.data.storage);
    } catch {
      // Storage check is best effort; the server still enforces it.
    }
  }

  function addFiles(incoming: FileList | File[]) {
    const list = Array.from(incoming);
    setFiles((current) => {
      const known = new Set(current.map((item) => item.id));
      const next = [...current];
      for (const file of list) {
        const id = makeId(file);
        if (known.has(id)) continue;
        known.add(id);
        next.push({ id, file, topicOverride: '', status: 'pending', progress: 0, documentId: null, message: null });
      }
      return next;
    });
    void loadStorage();
  }

  function removeFile(id: string) {
    setFiles((current) => current.filter((item) => item.id !== id));
  }

  function updateFile(id: string, patch: Partial<SelectedFile>) {
    setFiles((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  const totalBytes = files.reduce((sum, item) => sum + item.file.size, 0);
  const remainingBytes = storage ? storage.quotaBytes - storage.originalBytes : null;
  const quotaExceeded = remainingBytes !== null && totalBytes > remainingBytes;

  async function uploadOne(item: SelectedFile): Promise<void> {
    const form = new FormData();
    form.set('file', item.file);
    form.set('topic', item.topicOverride.trim() || topic.trim());
    if (item.file.name) form.set('title', item.file.name.replace(/\.[^.]+$/, ''));

    updateFile(item.id, { status: 'uploading', progress: 0, message: null });

    const result = await new Promise<{ ok: boolean; id?: string; message?: string }>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/v1/documents');
      xhr.withCredentials = true;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          updateFile(item.id, { progress: Math.round((event.loaded / event.total) * 100) });
        }
      };
      xhr.onload = () => {
        let json: { data?: { id?: string }; error?: { message?: string }; message?: string } = {};
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          json = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && json.data?.id) {
          resolve({ ok: true, id: json.data.id });
        } else {
          resolve({ ok: false, message: json.error?.message ?? json.message ?? 'Upload failed.' });
        }
      };
      xhr.onerror = () => resolve({ ok: false, message: 'Upload failed.' });
      xhr.send(form);
    });

    if (!result.ok) {
      updateFile(item.id, { status: 'failed', message: result.message ?? 'Upload failed.' });
      return;
    }

    updateFile(item.id, { status: 'processing', documentId: result.id ?? null, progress: 100, message: 'Uploaded. Processing…' });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (files.length === 0) {
      setMessage('Choose at least one file first.');
      return;
    }
    if (quotaExceeded) {
      setMessage('This batch is larger than the remaining storage quota.');
      return;
    }

    setMessage(null);
    setBusy(true);
    for (const item of files.filter((file) => file.status === 'pending' || file.status === 'failed')) {
      await uploadOne(item);
    }

    const ids = files.map((file) => file.documentId).filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      const started = Date.now();
      while (Date.now() - started < 90000) {
        const response = await fetch('/api/v1/documents', { credentials: 'same-origin' });
        if (response.ok) {
          const json = (await response.json()) as { data?: { documents?: { id: string; status: string; errorMessage?: string | null }[] } };
          const byId = new Map((json.data?.documents ?? []).map((document) => [document.id, document]));
          let allDone = true;
          setFiles((current) =>
            current.map((item) => {
              if (!item.documentId) return item;
              const document = byId.get(item.documentId);
              if (!document) return item;
              if (document.status === 'completed' || document.status === 'partially_processed') {
                return { ...item, status: 'complete', message: 'Processed.' };
              }
              if (document.status === 'failed') {
                return { ...item, status: 'failed', message: document.errorMessage ?? 'Processing failed.' };
              }
              allDone = false;
              return { ...item, status: 'processing', message: document.errorMessage ?? 'Processing…' };
            }),
          );
          if (allDone) break;
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    setBusy(false);
    setMessage('Upload and processing finished. Refreshing…');
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (event.dataTransfer.files.length > 0) addFiles(event.dataTransfer.files);
        }}
        className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          dragging ? 'border-slate-900 bg-slate-50' : 'border-slate-300 bg-white'
        }`}
      >
        <p className="text-sm font-medium text-slate-900">Drop photos or files here</p>
        <p className="mt-1 text-xs text-slate-500">
          or choose files. PDF, PNG, JPEG or TXT, up to {maxMb} MB each.
        </p>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.txt,application/pdf,image/png,image/jpeg,text/plain"
          className="mt-3 block w-full text-sm"
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </div>

      <label className="block text-sm">
        <span className="text-slate-700">Topic for this batch (optional, used for notes)</span>
        <input
          type="text"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          maxLength={LIBRARY_LIMITS.titleMaxLength}
          placeholder="For example: UNO rules, MCQ set 1"
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      {storage ? (
        <p className="text-xs text-slate-500">
          Storage: {formatMb(storage.originalBytes)} of {formatMb(storage.quotaBytes)} used.
          {remainingBytes !== null ? ` ${formatMb(remainingBytes)} free.` : ''}
        </p>
      ) : null}
      {quotaExceeded ? (
        <p className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
          This batch is larger than the remaining storage quota.
        </p>
      ) : null}

      {files.length > 0 ? (
        <ul className="space-y-3">
          {files.map((item) => (
            <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{item.file.name}</p>
                  <p className="text-xs text-slate-500">{formatMb(item.file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(item.id)}
                  disabled={busy}
                  className="text-xs text-slate-600 underline disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
              <label className="mt-2 block text-xs">
                <span className="text-slate-600">Topic override (optional)</span>
                <input
                  type="text"
                  value={item.topicOverride}
                  onChange={(event) => updateFile(item.id, { topicOverride: event.target.value })}
                  maxLength={LIBRARY_LIMITS.titleMaxLength}
                  className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
                />
              </label>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full bg-slate-700" style={{ width: `${item.progress}%` }} />
                </div>
                <span className="text-xs text-slate-600">{item.status}</span>
              </div>
              {item.message ? <p className="mt-1 text-xs text-slate-600">{item.message}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy || files.length === 0 || quotaExceeded}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? 'Uploading…' : `Upload ${files.length || ''} file${files.length === 1 ? '' : 's'}`.trim()}
        </button>
        <p className="text-xs text-slate-500">Files upload one by one. One failure does not stop the rest.</p>
      </div>

      {message ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-sm text-slate-800" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
