'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { requestJson } from '@/lib/client-api';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Chat with a note: send an instruction, apply it to the note, keep history and undo. */
export function NoteChat({ noteId }: { noteId: string }) {
  const router = useRouter();
  const storageKey = `note-chat:${noteId}`;
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as ChatMessage[]) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undoBody, setUndoBody] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(`${storageKey}:undo`);
    } catch {
      return null;
    }
  });

  function persistMessages(next: ChatMessage[]) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
  }

  async function send() {
    const instruction = input.trim();
    if (instruction.length === 0 || busy) return;

    const userMessage: ChatMessage = { role: 'user', content: instruction };
    const withUser = [...messages, userMessage];
    setMessages(withUser);
    persistMessages(withUser);
    setInput('');
    setBusy(true);
    setError(null);

    const result = await requestJson<{ note: unknown; reply: string; previousBody: string }>(
      `/api/v1/notes/${noteId}/chat`,
      'POST',
      { instruction },
    );

    if (!result.ok || !result.data) {
      setError(result.message);
      // Keep the instruction so it can be retried.
      setInput(instruction);
      const reverted = messages;
      setMessages(reverted);
      persistMessages(reverted);
      setBusy(false);
      return;
    }

    try {
      window.localStorage.setItem(`${storageKey}:undo`, result.data.previousBody);
    } catch {
      // Ignore storage errors.
    }
    setUndoBody(result.data.previousBody);

    const assistantMessage: ChatMessage = { role: 'assistant', content: result.data.reply };
    const withReply = [...withUser, assistantMessage];
    setMessages(withReply);
    persistMessages(withReply);
    setBusy(false);
    router.refresh();
  }

  async function undo() {
    if (!undoBody || busy) return;
    setBusy(true);
    setError(null);
    const result = await requestJson(`/api/v1/notes/${noteId}`, 'PATCH', { body: undoBody });
    if (!result.ok) {
      setError(result.message);
      setBusy(false);
      return;
    }
    try {
      window.localStorage.removeItem(`${storageKey}:undo`);
    } catch {
      // Ignore storage errors.
    }
    setUndoBody(null);
    const message: ChatMessage = { role: 'assistant', content: 'Undid the last change.' };
    const next = [...messages, message];
    setMessages(next);
    persistMessages(next);
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="rounded-md border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-900">Chat with this note</h2>
      <p className="mt-1 text-xs text-slate-500">
        Type an instruction. The AI changes the note text and keeps the original source text untouched.
      </p>
      <div className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-md bg-slate-50 p-3">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-500">No messages yet.</p>
        ) : null}
        {messages.map((message, index) => (
          <div key={index} className="text-sm">
            <span className="font-medium text-slate-900">
              {message.role === 'user' ? 'You: ' : 'AI: '}
            </span>
            <span className="whitespace-pre-wrap text-slate-700">{message.content}</span>
          </div>
        ))}
      </div>
      {error ? (
        <p className="mt-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          rows={2}
          placeholder="For example: change point 2 to say ...; remove the third bullet; make this shorter."
          className="flex-1 rounded-md border border-slate-300 p-2 text-sm"
          disabled={busy}
        />
        <div className="flex gap-2 sm:flex-col">
          <button
            type="button"
            onClick={send}
            disabled={busy || input.trim().length === 0}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {busy ? 'Working…' : 'Send'}
          </button>
          <button
            type="button"
            onClick={undo}
            disabled={busy || !undoBody}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 disabled:opacity-60"
          >
            Undo last change
          </button>
        </div>
      </div>
    </section>
  );
}