'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';
import type { MappingStatus } from '@shared/types/library';

export interface MappingOption {
  id: string;
  title: string;
  chapterTitle: string;
  subjectTitle: string;
}

/**
 * Optional syllabus mapping. When no verified topic exists, this shows the
 * unmapped state and offers nothing to guess. Mapping never reprocesses a file.
 */
export function SyllabusMapping({
  endpoint,
  currentTopicId,
  currentStatus,
  options,
}: {
  endpoint: string;
  currentTopicId: string | null;
  currentStatus: MappingStatus;
  options: readonly MappingOption[];
}) {
  const router = useRouter();
  const [topicId, setTopicId] = useState(currentTopicId ?? '');
  const [status, setStatus] = useState<MappingStatus>(currentStatus);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();

  if (options.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        Not mapped to a syllabus topic. No verified syllabus topic exists yet, so there is nothing
        to map to. Mapping is optional and will not change this content.
      </p>
    );
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    const result = await requestJson(endpoint, 'PATCH', {
      syllabusTopicId: topicId === '' ? null : topicId,
      syllabusMappingStatus: topicId === '' ? 'unmapped' : status,
    });
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs text-slate-600">
        Syllabus topic (optional)
        <select
          value={topicId}
          onChange={(event) => {
            setTopicId(event.target.value);
            if (event.target.value === '') setStatus('unmapped');
            else if (status === 'unmapped') setStatus('suggested');
          }}
          className="mt-1 block max-w-xs rounded-md border border-slate-300 px-2 py-1 text-sm"
        >
          <option value="">Not mapped</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.subjectTitle} / {option.chapterTitle} / {option.title}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-slate-600">
        State
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value as MappingStatus)}
          disabled={topicId === ''}
          className="mt-1 block rounded-md border border-slate-300 px-2 py-1 text-sm disabled:opacity-60"
        >
          <option value="suggested">Suggested</option>
          <option value="confirmed">Confirmed</option>
        </select>
      </label>
      <button
        type="button"
        onClick={save}
        disabled={busy}
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 disabled:opacity-60"
      >
        {busy ? 'Saving…' : 'Save mapping'}
      </button>
      {message ? <span className="text-xs text-red-700">{message}</span> : null}
    </div>
  );
}
