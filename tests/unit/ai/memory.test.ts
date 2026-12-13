import { describe, expect, it } from 'vitest';
import {
  buildConversationSummary,
  createMemoryService,
  memoryContentKey,
  normaliseMemoryContent,
  retrieveMemoriesForPrompt,
} from '@modules/ai-assistant';
import type { AiStoredMessage } from '@shared/types/ai';
import { createAiFake, USER_A, USER_B } from './fake-ai-supabase';

/**
 * Memory rules: categories, no duplicates, user correction, user deletion and
 * isolation between two users.
 */

describe('memory keys', () => {
  it('normalises spacing and punctuation', () => {
    expect(normaliseMemoryContent('  I  prefer   Nepali ')).toBe('I prefer Nepali');
    expect(memoryContentKey('learning_preference', 'I prefer Nepali!')).toBe(
      'learning_preference:i prefer nepali',
    );
  });
});

describe('memory service', () => {
  it('stores a memory for its owner', async () => {
    const { client, db } = createAiFake();
    const service = createMemoryService(client);
    const result = await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'I keep mixing up fundamental rights and directive principles.',
      verified: true,
    });
    expect(result.error).toBeNull();
    expect(result.data?.created).toBe(true);
    expect(db.ai_memories ?? []).toHaveLength(1);
  });

  it('updates an existing memory instead of a duplicate', async () => {
    const { client, db } = createAiFake();
    const service = createMemoryService(client);
    await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'I mix up rights and duties.',
      verified: true,
    });
    const again = await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: '  i mix up   rights and duties.  ',
      verified: true,
    });
    expect(again.data?.created).toBe(false);
    expect(db.ai_memories ?? []).toHaveLength(1);
  });

  it('keeps the same text in two categories separate', async () => {
    const { client, db } = createAiFake();
    const service = createMemoryService(client);
    await service.remember({ userId: USER_A, category: 'weak_topic', content: 'Federalism' });
    await service.remember({ userId: USER_A, category: 'revision_history', content: 'Federalism' });
    expect(db.ai_memories ?? []).toHaveLength(2);
  });

  it('marks an AI-derived memory as unconfirmed until the user confirms it', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    const saved = await service.remember({
      userId: USER_A,
      category: 'learning_progress',
      content: 'The user finished two practice sets.',
    });
    expect(saved.data?.memory.verified).toBe(false);

    const confirmed = await service.update(USER_A, saved.data!.memory.id, { verified: true });
    expect(confirmed.data?.verified).toBe(true);
  });

  it('lets the user correct the text, and rekeys the row', async () => {
    const { client, db } = createAiFake();
    const service = createMemoryService(client);
    const saved = await service.remember({
      userId: USER_A,
      category: 'learning_preference',
      content: 'Prefer English explanations.',
    });
    const updated = await service.update(USER_A, saved.data!.memory.id, {
      content: 'Prefer Nepali explanations.',
    });
    expect(updated.data?.content).toBe('Prefer Nepali explanations.');
    expect((db.ai_memories ?? [])[0]?.content_key).toBe(
      memoryContentKey('learning_preference', 'Prefer Nepali explanations.'),
    );
  });

  it('deletes a memory on request and stops using it', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    const saved = await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'Weak in fiscal policy.',
      verified: true,
    });
    const deleted = await service.forget(USER_A, saved.data!.memory.id);
    expect(deleted.data?.status).toBe('deleted');

    const remaining = await service.list(USER_A, { status: 'active' });
    expect(remaining.data).toHaveLength(0);

    const prompt = await retrieveMemoriesForPrompt(client, USER_A, 'fiscal policy');
    expect(prompt.data).toEqual([]);
  });

  it('does not let user B read, change or delete user A memory', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    const saved = await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'Weak in fiscal policy.',
      verified: true,
    });
    const memoryId = saved.data!.memory.id;

    const listB = await service.list(USER_B);
    expect(listB.data).toHaveLength(0);

    const updateB = await service.update(USER_B, memoryId, { content: 'changed by B' });
    expect(updateB.error?.code).toBe('not_found');

    const forgetB = await service.forget(USER_B, memoryId);
    expect(forgetB.error?.code).toBe('not_found');

    const listA = await service.list(USER_A);
    expect(listA.data?.[0]?.content).toBe('Weak in fiscal policy.');
  });

  it('refuses an empty memory and a memory that is too long', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    expect((await service.remember({ userId: USER_A, category: 'weak_topic', content: 'a' })).error?.code).toBe(
      'invalid_input',
    );
    expect(
      (await service.remember({
        userId: USER_A,
        category: 'weak_topic',
        content: 'x'.repeat(2500),
      })).error?.code,
    ).toBe('invalid_input');
  });

  it('retrieves memory that matches the question first', async () => {
    const { client } = createAiFake();
    const service = createMemoryService(client);
    await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'Weak in monetary policy.',
      verified: true,
    });
    await service.remember({
      userId: USER_A,
      category: 'weak_topic',
      content: 'Weak in constitutional law.',
      verified: true,
    });
    const result = await service.retrieve(USER_A, 'explain monetary policy');
    expect(result.data?.[0]?.content).toContain('monetary policy');
  });
});

describe('conversation summary', () => {
  it('summarises the user turns and marks nothing as a fact', async () => {
    const messages: AiStoredMessage[] = [
      {
        id: 'm1',
        conversationId: 'c1',
        userId: USER_A,
        role: 'user',
        content: 'Explain federalism.',
        provider: null,
        model: null,
        isMock: false,
        finishReason: null,
        errorKind: null,
        promptTokens: null,
        completionTokens: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        citations: [],
      },
    ];
    const summary = buildConversationSummary(messages);
    expect(summary).toContain('1 question');
    expect(summary).toContain('federalism');
    expect(buildConversationSummary([])).toBeNull();
  });
});
