'use client';

import { useMemo, useState } from 'react';
import { requestJson } from '@/lib/client-api';
import { Button } from '@/components/ui/button';
import { inputClassName } from '@/components/ui/field';
import { AI_MEMORY_CATEGORY_LABELS } from '@shared/constants/ai';
import type { AiConversation, AiMemory, AiStoredMessage } from '@shared/types/ai';

interface ConversationOption {
  id: string;
  title: string;
}

interface DocumentOption {
  id: string;
  title: string;
}

interface SourceRow {
  sourceType: string;
  label: string;
  pageNumber: number | null;
  excerpt: string;
  reviewState: string | null;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isMock?: boolean;
  warnings?: string[];
  sources?: SourceRow[];
}

interface ChatResponse {
  conversationId: string;
  message: AiStoredMessage;
  sources: {
    sourceType: string;
    documentTitle: string | null;
    pageNumber: number | null;
    excerpt: string;
    reviewState: string | null;
  }[];
  warnings: string[];
  provider: { id: string; model: string | null; isMock: boolean; fallbackUsed: boolean };
}

const SOURCE_LABELS: Record<string, string> = {
  document_page: 'Uploaded document',
  study_note: 'Your note',
  question: 'Question bank',
  examination_result: 'Submitted result',
  memory: 'Saved memory',
};

const card = 'rounded-lg border border-slate-200 bg-white';

export function StudyCompanion({
  statusMessage,
  provider,
  isMock,
  enabled,
  conversations: initialConversations,
  memories: initialMemories,
  documents,
}: {
  statusMessage: string;
  provider: string | null;
  isMock: boolean;
  enabled: boolean;
  conversations: ConversationOption[];
  memories: AiMemory[];
  documents: DocumentOption[];
}) {
  const [conversations, setConversations] = useState<ConversationOption[]>(initialConversations);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memories, setMemories] = useState<AiMemory[]>(initialMemories);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memoryBusy, setMemoryBusy] = useState(false);

  const canSend = useMemo(
    () => enabled && !busy && input.trim().length > 0,
    [enabled, busy, input],
  );

  async function loadConversation(id: string) {
    setConversationId(id);
    setError(null);
    setBusy(true);
    const result = await requestJson<{ conversation: AiConversation; messages: AiStoredMessage[] }>(
      `/api/v1/ai/conversations/${id}`,
      'GET',
    );
    setBusy(false);
    if (!result.ok || !result.data) {
      setError(result.message ?? 'The conversation could not be loaded.');
      return;
    }
    setTurns(
      result.data.messages.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        isMock: message.isMock,
        sources: message.citations.map((citation) => ({
          sourceType: citation.sourceType,
          label: SOURCE_LABELS[citation.sourceType] ?? 'Source',
          pageNumber: citation.pageNumber,
          excerpt: citation.excerpt ?? '',
          reviewState: citation.verified ? 'verified' : 'unverified',
        })),
      })),
    );
  }

  async function send() {
    const message = input.trim();
    if (!message) return;
    setBusy(true);
    setError(null);
    setTurns((current) => [
      ...current,
      { id: `local-${current.length + 1}`, role: 'user', content: message },
    ]);

    const result = await requestJson<ChatResponse>('/api/v1/ai/chat', 'POST', {
      message,
      conversationId,
      documentId: documentId === '' ? null : documentId,
      language: 'en',
    });
    setBusy(false);

    if (!result.ok || !result.data) {
      setError(result.message ?? 'The answer failed.');
      return;
    }

    const answer = result.data;
    if (answer.conversationId !== conversationId) {
      setConversationId(answer.conversationId);
      setConversations((current) =>
        current.some((conversation) => conversation.id === answer.conversationId)
          ? current
          : [
              {
                id: answer.conversationId,
                title: message.length > 60 ? `${message.slice(0, 60)}…` : message,
              },
              ...current,
            ],
      );
    }
    setInput('');
    setTurns((current) => [
      ...current,
      {
        id: answer.message.id,
        role: 'assistant',
        content: answer.message.content,
        isMock: answer.provider.isMock,
        warnings: answer.warnings,
        sources: answer.sources.map((source) => ({
          sourceType: source.sourceType,
          label:
            source.sourceType === 'document_page' && source.documentTitle
              ? source.documentTitle
              : SOURCE_LABELS[source.sourceType] ?? 'Source',
          pageNumber: source.pageNumber,
          excerpt: source.excerpt,
          reviewState: source.reviewState,
        })),
      },
    ]);
  }

  async function deleteConversation() {
    if (!conversationId) return;
    setError(null);
    const result = await requestJson<{ id: string }>(
      `/api/v1/ai/conversations/${conversationId}`,
      'DELETE',
    );
    if (!result.ok) {
      setError(result.message ?? 'The conversation could not be deleted.');
      return;
    }
    setConversations((current) =>
      current.filter((conversation) => conversation.id !== conversationId),
    );
    setConversationId(null);
    setTurns([]);
  }

  async function summarise() {
    if (!conversationId) return;
    setError(null);
    setMemoryBusy(true);
    const result = await requestJson<{ memory: AiMemory; created: boolean }>(
      `/api/v1/ai/conversations/${conversationId}/summary`,
      'POST',
    );
    setMemoryBusy(false);
    if (!result.ok || !result.data) {
      setError(result.message ?? 'The summary could not be saved.');
      return;
    }
    const { memory, created } = result.data;
    setMemories((current) =>
      created
        ? [memory, ...current]
        : current.map((row) => (row.id === memory.id ? memory : row)),
    );
  }

  async function forget(memoryId: string) {
    const result = await requestJson<AiMemory>(`/api/v1/ai/memories/${memoryId}`, 'DELETE');
    if (!result.ok) {
      setError(result.message ?? 'The memory could not be deleted.');
      return;
    }
    setMemories((current) => current.filter((memory) => memory.id !== memoryId));
    if (editingMemoryId === memoryId) setEditingMemoryId(null);
  }

  function startEditing(memory: AiMemory) {
    setEditingMemoryId(memory.id);
    setMemoryDraft(memory.content);
  }

  async function saveMemory(memoryId: string) {
    const content = memoryDraft.trim();
    if (content.length < 3) {
      setError('A memory needs at least three characters.');
      return;
    }
    setError(null);
    setMemoryBusy(true);
    const result = await requestJson<AiMemory>(`/api/v1/ai/memories/${memoryId}`, 'PATCH', {
      content,
      // The user wrote this text, so the row is confirmed.
      verified: true,
    });
    setMemoryBusy(false);
    if (!result.ok || !result.data) {
      setError(result.message ?? 'The memory could not be saved.');
      return;
    }
    const saved = result.data;
    setMemories((current) => current.map((row) => (row.id === saved.id ? saved : row)));
    setEditingMemoryId(null);
  }

  const statusTone = !enabled
    ? 'border-amber-300 bg-amber-50 text-amber-900'
    : isMock
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : 'border-emerald-200 bg-emerald-50 text-emerald-900';
  const statusLabel = !enabled ? 'Off' : isMock ? 'Test provider' : 'Live provider';

  return (
    // The app shell is one column (max-w-3xl), so this screen stays one column
    // too: chat first, then saved memory. Each card holds its own width.
    <div className="space-y-4">
      {/* ---------- Chat column ---------- */}
      <div className="min-w-0 space-y-4">
        <div className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${statusTone}`}>
          <span className="rounded-full border border-current px-2 py-0.5 text-xs font-semibold">
            {statusLabel}
          </span>
          <p className="min-w-0 flex-1 text-sm break-words">{statusMessage}</p>
          {provider ? (
            <span className="text-xs font-medium opacity-80">Provider: {provider}</span>
          ) : null}
        </div>

        <div className={`${card} p-4`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="block text-sm font-medium text-slate-800" htmlFor="conversation">
                Conversation
              </label>
              <select
                id="conversation"
                className={`${inputClassName} mt-1`}
                value={conversationId ?? ''}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === '') {
                    setConversationId(null);
                    setTurns([]);
                    setError(null);
                    return;
                  }
                  void loadConversation(value);
                }}
              >
                <option value="">New conversation</option>
                {conversations.map((conversation) => (
                  <option key={conversation.id} value={conversation.id}>
                    {conversation.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-slate-800" htmlFor="document">
                Focus on one document
              </label>
              <select
                id="document"
                className={`${inputClassName} mt-1`}
                value={documentId}
                onChange={(event) => setDocumentId(event.target.value)}
              >
                <option value="">All my material</option>
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {conversationId ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 min-w-0"
                onClick={() => void summarise()}
                disabled={memoryBusy}
              >
                {memoryBusy ? 'Saving…' : 'Summarise to memory'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 min-w-0"
                onClick={() => void deleteConversation()}
                disabled={busy}
              >
                Delete conversation
              </Button>
            </div>
          ) : null}
        </div>

        <section
          className={`${card} flex flex-col`}
          aria-label="Conversation"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Conversation</h2>
            {turns.length > 0 ? (
              <span className="text-xs text-slate-500">{turns.length} turn(s)</span>
            ) : null}
          </div>

          <div className="min-h-[12rem] space-y-3 p-4 md:max-h-[60vh] md:overflow-y-auto">
            {turns.length === 0 ? (
              <div className="rounded-md border border-dashed border-slate-300 p-4 text-sm text-slate-600">
                <p className="font-medium text-slate-800">No question yet.</p>
                <p className="mt-1">
                  Ask about your notes, a question, or a submitted result. Answers cite the
                  source, and the page when the page exists.
                </p>
              </div>
            ) : (
              turns.map((turn) => (
                <article
                  key={turn.id}
                  className={
                    turn.role === 'user'
                      ? 'rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900'
                      : 'rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-800'
                  }
                >
                  <h3 className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {turn.role === 'user' ? 'You' : 'Study companion'}
                    {turn.isMock ? (
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-amber-900">
                        test answer
                      </span>
                    ) : null}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap break-words">{turn.content}</p>

                  {turn.warnings && turn.warnings.length > 0 ? (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-800">
                      {turn.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  ) : null}

                  {turn.sources && turn.sources.length > 0 ? (
                    <div className="mt-3 border-t border-slate-200 pt-2">
                      <h4 className="text-xs font-semibold text-slate-600">Sources</h4>
                      <ul className="mt-1 space-y-1">
                        {turn.sources.map((source, index) => (
                          <li
                            key={`${turn.id}-${index}`}
                            className="flex flex-wrap items-center gap-2 text-xs text-slate-600"
                          >
                            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900 px-1.5 text-[10px] font-semibold text-white">
                              {index + 1}
                            </span>
                            <span className="min-w-0 break-words">{source.label}</span>
                            <span className="rounded-full border border-slate-200 px-2 py-0.5">
                              {source.pageNumber === null
                                ? 'no page'
                                : `page ${source.pageNumber}`}
                            </span>
                            {source.reviewState ? (
                              <span className="text-slate-500">{source.reviewState}</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </article>
              ))
            )}

            {busy ? (
              <p className="text-sm text-slate-500" aria-live="polite">
                Working…
              </p>
            ) : null}
          </div>

          {error ? (
            <p
              role="alert"
              className="mx-4 mb-4 rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800 break-words"
            >
              {error}
            </p>
          ) : null}
        </section>

        <div className={`${card} space-y-2 p-4`}>
          <label className="block text-sm font-medium text-slate-800" htmlFor="question">
            Your question
          </label>
          <textarea
            id="question"
            rows={3}
            className={inputClassName}
            value={input}
            maxLength={2000}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Explain this topic in simple language. / Why was my answer wrong?"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" className="min-h-11" onClick={send} disabled={!canSend}>
              {busy ? 'Asking…' : 'Ask'}
            </Button>
            <span className="text-xs text-slate-500">{input.length}/2000</span>
          </div>
          {!enabled ? (
            <p className="text-xs text-slate-500">
              The companion is off until a provider is configured on the server.
            </p>
          ) : null}
        </div>
      </div>

      {/* ---------- Saved memory ---------- */}
      <section className={`${card} min-w-0 p-4`} aria-label="Saved memory">
        <h2 className="text-base font-semibold text-slate-900">Saved memory</h2>
        <p className="mt-1 text-xs text-slate-600">
          These rows are yours. A chat turn never saves one by itself. Edit a row to correct it,
          or delete it and the companion stops using it.
        </p>

        {memories.length === 0 ? (
          <div className="mt-3 rounded-md border border-dashed border-slate-300 p-3 text-sm text-slate-600">
            No saved memory yet. Use “Summarise to memory”, or save a fact from the API.
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {memories.map((memory) => (
              <li key={memory.id} className="rounded-md border border-slate-200 p-3 text-sm">
                <p className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                  <span>{AI_MEMORY_CATEGORY_LABELS[memory.category]}</span>
                  <span
                    className={
                      memory.verified
                        ? 'rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] normal-case tracking-normal text-emerald-900'
                        : 'rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] normal-case tracking-normal text-amber-900'
                    }
                  >
                    {memory.verified ? 'confirmed' : 'not confirmed'}
                  </span>
                </p>

                {editingMemoryId === memory.id ? (
                  <textarea
                    className={`${inputClassName} mt-2`}
                    rows={3}
                    maxLength={2000}
                    value={memoryDraft}
                    aria-label="Correct this memory"
                    onChange={(event) => setMemoryDraft(event.target.value)}
                  />
                ) : (
                  <p className="mt-1 break-words text-slate-800">{memory.content}</p>
                )}

                <div className="mt-2 flex flex-wrap gap-2">
                  {editingMemoryId === memory.id ? (
                    <>
                      <Button
                        type="button"
                        className="min-h-11"
                        onClick={() => void saveMemory(memory.id)}
                        disabled={memoryBusy}
                      >
                        {memoryBusy ? 'Saving…' : 'Save'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        onClick={() => setEditingMemoryId(null)}
                        disabled={memoryBusy}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        onClick={() => startEditing(memory)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        onClick={() => void forget(memory.id)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
