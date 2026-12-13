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

export function StudyCompanion({
  statusMessage,
  provider,
  isMock,
  enabled,
  conversations,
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
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memories, setMemories] = useState<AiMemory[]>(initialMemories);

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
    setConversationId(answer.conversationId);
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

  async function forget(memoryId: string) {
    const result = await requestJson<AiMemory>(`/api/v1/ai/memories/${memoryId}`, 'DELETE');
    if (!result.ok) {
      setError(result.message ?? 'The memory could not be deleted.');
      return;
    }
    setMemories((current) => current.filter((memory) => memory.id !== memoryId));
  }

  return (
    <div className="space-y-4">
      <p
        className={`rounded-md border p-3 text-sm ${
          isMock
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : enabled
              ? 'border-slate-200 bg-white text-slate-700'
              : 'border-amber-300 bg-amber-50 text-amber-900'
        }`}
      >
        {statusMessage}
        {provider ? ` Provider: ${provider}.` : ''}
      </p>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <label className="sr-only" htmlFor="conversation">
          Conversation
        </label>
        <select
          id="conversation"
          className={inputClassName}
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
        <label className="sr-only" htmlFor="document">
          Focus on one document
        </label>
        <select
          id="document"
          className={inputClassName}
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

      <div className="min-h-[12rem] space-y-3 rounded-md border border-slate-200 bg-white p-3">
        {turns.length === 0 ? (
          <p className="text-sm text-slate-600">
            Ask about your notes, a question, or a submitted result. Answers cite the source and
            the page when the page exists.
          </p>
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
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {turn.role === 'user' ? 'You' : 'Study companion'}
                {turn.isMock ? ' · test answer' : ''}
              </h3>
              <p className="mt-1 whitespace-pre-wrap">{turn.content}</p>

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
                  <ul className="mt-1 space-y-1 text-xs text-slate-600">
                    {turn.sources.map((source, index) => (
                      <li key={`${turn.id}-${index}`}>
                        [{index + 1}] {source.label}
                        {source.pageNumber === null ? ' · no page' : ` · page ${source.pageNumber}`}
                        {source.reviewState ? ` · ${source.reviewState}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </article>
          ))
        )}
        {busy ? <p className="text-sm text-slate-500">Working…</p> : null}
        {error ? (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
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
        <Button type="button" onClick={send} disabled={!canSend}>
          {busy ? 'Asking…' : 'Ask'}
        </Button>
        {!enabled ? (
          <p className="text-xs text-slate-500">
            The companion is off until a provider is configured on the server.
          </p>
        ) : null}
      </div>

      <section className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold text-slate-900">Saved memory</h2>
        <p className="mt-1 text-xs text-slate-600">
          These rows are yours. Delete one and the companion stops using it.
        </p>
        {memories.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No saved memory yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {memories.map((memory) => (
              <li
                key={memory.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-200 p-2 text-sm"
              >
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    {AI_MEMORY_CATEGORY_LABELS[memory.category]}
                    {memory.verified ? '' : ' · not confirmed'}
                  </p>
                  <p className="text-slate-800">{memory.content}</p>
                </div>
                <Button type="button" variant="secondary" onClick={() => void forget(memory.id)}>
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
