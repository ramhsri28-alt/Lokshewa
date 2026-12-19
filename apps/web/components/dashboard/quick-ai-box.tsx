'use client';

import { useState } from 'react';
import { ROUTES } from '@shared/constants/app';

/**
 * Dashboard quick ask box.
 *
 * It uses the same chat route as the AI page. The answer shows here, in a
 * plain box. If AI is not set up, it says so. It never shows a fake answer.
 */
type ChatResponse = {
  message: { id: string; content: string };
  provider: { isMock: boolean };
  warnings: string[];
};

export function QuickAiBox() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function ask() {
    const message = value.trim();
    if (!message || busy) return;
    setBusy(true);
    setNotice(null);
    setAnswer(null);
    try {
      const res = await fetch('/api/v1/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, conversationId: null, documentId: null, language: 'en' }),
      });
      const payload = (await res.json().catch(() => null)) as
        | { data?: ChatResponse; error?: { message?: string }; message?: string }
        | null;
      if (!res.ok || !payload?.data) {
        setNotice(
          payload?.error?.message ??
            payload?.message ??
            'AI is not ready yet. Open AI Assistant to see the reason and fix it in Settings.',
        );
        return;
      }
      const data = payload.data;
      setAnswer(data.provider.isMock ? `${data.message.content}\n\n(Mock answer — set a real AI key in Settings for real answers.)` : data.message.content);
      setValue('');
    } catch {
      setNotice('AI is not ready yet. Open AI Assistant to see the reason and fix it in Settings.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col justify-between gap-3">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-warm-pill text-3xl">
          💬
        </span>
        <div>
          <h2 className="font-headline text-card-title text-white">AI Assistant</h2>
          <p className="text-label-sm text-white/90">Your personal study buddy!</p>
        </div>
      </div>

      <p className="text-label-sm text-white/85">
        Ask me anything about your preparation...
      </p>

      {answer ? (
        <div role="status" className="max-h-44 overflow-auto rounded-xl bg-white p-3 text-label-sm text-ink-primary">
          <p className="whitespace-pre-wrap">{answer}</p>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-xl bg-white p-3 text-label-sm text-ink-primary">{notice}</p>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
        className="flex items-center gap-2 rounded-full bg-white py-1 pl-4 pr-1"
      >
        <label className="sr-only" htmlFor="dashboard-ai-question">Ask AI Assistant</label>
        <input
          id="dashboard-ai-question"
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Type your question..."
          className="min-w-0 flex-1 border-0 bg-transparent text-label-sm text-ink-primary placeholder:text-ink-secondary focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || value.trim().length === 0}
          aria-label="Send question"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-orange text-white transition-colors hover:bg-accent-orange-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? '…' : '›'}
        </button>
      </form>

      <a
        href={ROUTES.ai}
        className="self-start text-label-sm font-semibold text-white underline underline-offset-2 no-underline"
      >
        Open full AI Assistant
      </a>
    </div>
  );
}
