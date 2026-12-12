'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';

/** One labelled button that calls the API and refreshes the page. */
export function ActionButton({
  label,
  url,
  method = 'POST',
  body,
  confirmText,
  variant = 'plain',
}: {
  label: string;
  url: string;
  method?: 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  confirmText?: string;
  variant?: 'plain' | 'danger' | 'primary';
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const className =
    variant === 'danger'
      ? 'rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700'
      : variant === 'primary'
        ? 'rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white'
        : 'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900';

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setMessage(null);
    const result = await requestJson(url, method, body);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={run} disabled={busy || pending} className={className}>
        {busy ? 'Working…' : label}
      </button>
      {message ? <span className="text-xs text-red-700">{message}</span> : null}
    </span>
  );
}
