import { describe, expect, it } from 'vitest';
import {
  answerQuestion,
  createMemoryService,
  rankMemories,
  retrieveMemoriesForPrompt,
  summariseConversation,
} from '@modules/ai-assistant';
import { createAiRouter } from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import { createMockProvider } from '@services/ai/providers/mock';
import type { AiMemory } from '@shared/types/ai';
import { createAiFake, USER_A, USER_B } from './fake-ai-supabase';

/**
 * Memory refinement rules.
 *
 * A chat turn never writes memory. An unrelated memory is never sent to a
 * prompt. A summary is saved only when the user asks, and it starts unconfirmed.
 */

const conversationRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'conv-a',
  user_id: USER_A,
  title: 'Explain federalism',
  status: 'active',
  provider: 'mock',
  model: 'mock-1',
  last_message_at: '2026-12-05T00:00:00.000Z',
  created_at: '2026-12-05T00:00:00.000Z',
  updated_at: '2026-12-05T00:00:00.000Z',
  ...overrides,
});

const messageRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'msg-1',
  conversation_id: 'conv-a',
  user_id: USER_A,
  role: 'user',
  content: 'Explain federalism in simple words.',
  provider: null,
  model: null,
  is_mock: false,
  finish_reason: null,
  error_kind: null,
  prompt_tokens: null,
  completion_tokens: null,
  created_at: '2026-12-05T00:00:00.000Z',
  ...overrides,
});

const memoryRow = (overrides: Partial<AiMemory> = {}): AiMemory => ({
  id: 'mem-1',
  userId: USER_A,
  category: 'weak_topic',
  content: 'Weak in monetary policy.',
  confidence: null,
  verified: true,
  status: 'active',
  sourceReference: null,
  sourceDocumentId: null,
  lastConfirmedAt: '2026-12-05T00:00:00.000Z',
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
  ...overrides,
});

describe('memory relevance', () => {
  it('drops a memory that has no word in common with the question', () => {
    const ranked = rankMemories(
      [
        memoryRow({ id: 'a', content: 'Weak in monetary policy.' }),
        memoryRow({ id: 'b', content: 'Prefers diagrams.' }),
      ],
      'explain monetary policy',
    );
    expect(ranked.map((memory) => memory.id)).toEqual(['a']);
  });

  it('always keeps a confirmed learning preference', () => {
    const ranked = rankMemories(
      [
        memoryRow({
          id: 'pref',
          category: 'learning_preference',
          content: 'Prefers short answers.',
          verified: true,
        }),
      ],
      'explain federalism',
    );
    expect(ranked.map((memory) => memory.id)).toEqual(['pref']);
  });

  it('does not keep an unconfirmed preference', () => {
    const ranked = rankMemories(
      [
        memoryRow({
          id: 'pref',
          category: 'learning_preference',
          content: 'Prefers short answers.',
          verified: false,
        }),
      ],
      'explain federalism',
    );
    expect(ranked).toHaveLength(0);
  });

  it('sends no unrelated memory to the prompt', async () => {
    const { client } = createAiFake({
      ai_memories: [
        {
          id: 'mem-1',
          user_id: USER_A,
          category: 'weak_topic',
          content: 'Weak in monetary policy.',
          content_key: 'weak_topic:weak in monetary policy',
          confidence: null,
          verified: true,
          status: 'active',
          source_reference: null,
          source_document_id: null,
          last_confirmed_at: '2026-12-05T00:00:00.000Z',
          created_at: '2026-12-05T00:00:00.000Z',
          updated_at: '2026-12-05T00:00:00.000Z',
        },
      ],
    });
    const prompt = await retrieveMemoriesForPrompt(client, USER_A, 'explain federalism');
    expect(prompt.data).toEqual([]);
  });
});

describe('memory editing checks', () => {
  it('refuses a corrected text that is too short or too long', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    const saved = await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'Weak in fiscal policy.',
      verified: true,
    });
    const id = saved.data!.memory.id;

    expect((await service.update(USER_A, id, { content: 'a' })).error?.code).toBe('invalid_input');
    expect(
      (await service.update(USER_A, id, { content: 'x'.repeat(2500) })).error?.code,
    ).toBe('invalid_input');

    const kept = await service.list(USER_A, { status: 'active' });
    expect(kept.data?.[0]?.content).toBe('Weak in fiscal policy.');
  });

  it('keeps a confirmed row confirmed when the user only changes the text', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    const saved = await service.remember({
      userId: USER_A,
      category: 'learning_preference',
      content: 'Prefer English.',
      verified: true,
    });
    const updated = await service.update(USER_A, saved.data!.memory.id, {
      content: 'Prefer Nepali.',
    });
    expect(updated.data?.content).toBe('Prefer Nepali.');
    expect(updated.data?.verified).toBe(true);
  });
});

describe('temporary conversation context', () => {
  it('a chat turn writes no memory by itself', async () => {
    const { client, db } = createAiFake();
    const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true, retries: 0 };
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [createMockProvider()] }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });
    expect(result.error).toBeNull();
    expect(db.ai_memories ?? []).toHaveLength(0);
  });

  it('saves a summary only when asked, and marks it unconfirmed', async () => {
    const { client } = createAiFake({
      ai_conversations: [conversationRow()],
      ai_messages: [
        messageRow(),
        messageRow({
          id: 'msg-2',
          role: 'assistant',
          content: 'Federalism divides power between levels.',
          provider: 'mock',
          model: 'mock-1',
          is_mock: true,
          created_at: '2026-12-05T00:00:01.000Z',
        }),
      ],
    });

    const result = await summariseConversation(client, USER_A, 'conv-a');
    expect(result.error).toBeNull();
    expect(result.data?.created).toBe(true);
    expect(result.data?.memory.category).toBe('conversation_summary');
    expect(result.data?.memory.verified).toBe(false);
    expect(result.data?.memory.content).toContain('federalism');

    // Asking again updates the same row instead of adding a duplicate.
    const again = await summariseConversation(client, USER_A, 'conv-a');
    expect(again.data?.created).toBe(false);
    const listed = await createMemoryService(client).list(USER_A, { status: 'active' });
    expect(listed.data).toHaveLength(1);
  });

  it('refuses a conversation of another user', async () => {
    const { client, db } = createAiFake({
      ai_conversations: [conversationRow()],
      ai_messages: [messageRow()],
    });
    const result = await summariseConversation(client, USER_B, 'conv-a');
    expect(result.error?.code).toBe('not_found');
    expect(db.ai_memories ?? []).toHaveLength(0);
  });

  it('refuses a conversation with no user question', async () => {
    const { client } = createAiFake({
      ai_conversations: [conversationRow()],
      ai_messages: [],
    });
    const result = await summariseConversation(client, USER_A, 'conv-a');
    expect(result.error?.code).toBe('invalid_input');
  });
});
