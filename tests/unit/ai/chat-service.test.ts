import { describe, expect, it } from 'vitest';
import { answerQuestion, generateDraftQuestions, parseDraftPayload } from '@modules/ai-assistant';
import { createAiRouter } from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import { createMockProvider } from '@services/ai/providers/mock';
import { AiProviderError, type AiProvider } from '@services/ai/provider';
import type { AiGeneratedText } from '@shared/types/ai';
import { createAiFake, USER_A, USER_B } from './fake-ai-supabase';

/**
 * End-to-end service behaviour with a fake database and a fake provider.
 * No network call and no real Supabase project is used.
 */

function fixedProvider(text: string): AiProvider {
  return {
    id: 'fixed',
    label: 'fixed test provider',
    isMock: false,
    isConfigured: () => true,
    async generate() {
      const data: AiGeneratedText = {
        text,
        provider: 'fixed',
        model: 'test-1',
        usage: { promptTokens: 1, completionTokens: 1 },
        finishReason: 'stop',
        isMock: false,
      };
      return { data, error: null };
    },
  };
}

function failingProvider(kind: 'timeout' | 'auth' = 'timeout'): AiProvider {
  return {
    id: 'broken',
    label: 'broken test provider',
    isMock: false,
    isConfigured: () => true,
    async generate() {
      throw new AiProviderError(kind, 'provider failed', 'broken');
    },
  };
}

const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true, retries: 0 };

describe('answerQuestion', () => {
  it('stores the question and a mock answer, and marks it as a test answer', async () => {
    const { client, db } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [createMockProvider()] }),
      userId: USER_A,
      message: 'Explain fundamental rights from my notes.',
    });

    expect(result.error).toBeNull();
    expect(result.data?.conversationId).toBeTruthy();
    expect(result.data?.message.isMock).toBe(true);
    expect(result.data?.warnings.join(' ')).toMatch(/test answer/);
    expect(db.ai_messages ?? []).toHaveLength(2);
    expect(db.ai_conversations ?? []).toHaveLength(1);
    expect((db.ai_conversations ?? [])[0]?.title).toContain('fundamental rights');
  });

  it('stores a citation only for a source the answer really cites', async () => {
    const { client, db } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, {
        providers: [fixedProvider('Rights are listed in the Constitution [source 1].')],
      }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });

    expect(result.error).toBeNull();
    expect(result.data?.message.citations).toHaveLength(1);
    expect(result.data?.message.citations[0]?.pageNumber).toBe(1);
    expect(result.data?.message.citations[0]?.verified).toBe(true);
    expect(db.ai_message_citations ?? []).toHaveLength(1);
  });

  it('saves no citation when the answer cites nothing', async () => {
    const { client, db } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [fixedProvider('A general answer.')] }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });
    expect(result.data?.message.citations).toHaveLength(0);
    expect(db.ai_message_citations ?? []).toHaveLength(0);
    expect(result.data?.warnings.join(' ')).toMatch(/cited no source/);
  });

  it('warns about an invented page number', async () => {
    const { client } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, {
        providers: [fixedProvider('Read page 99 for the full list.')],
      }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });
    expect(result.data?.warnings.join(' ')).toMatch(/page 99/);
  });

  it('returns the provider error and stores no answer text', async () => {
    const { client, db } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [failingProvider('timeout')] }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('ai_timeout');
    expect(db.ai_messages ?? []).toHaveLength(1);
    expect((db.ai_messages ?? [])[0]?.role).toBe('user');
  });

  it('refuses an answer-key request while an attempt is open, and stores nothing', async () => {
    const { client, db } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [createMockProvider()] }),
      userId: USER_A,
      message: 'Which option is correct in my current attempt?',
    });
    expect(result.error?.code).toBe('forbidden');
    expect(result.error?.message).toMatch(/in progress/);
    expect(db.ai_messages ?? []).toHaveLength(0);
    expect(db.ai_conversations ?? []).toHaveLength(0);
  });

  it('allows an ordinary question during an open attempt', async () => {
    const { client } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [createMockProvider()] }),
      userId: USER_A,
      message: 'Explain the difference between rights and duties.',
    });
    expect(result.error).toBeNull();
  });

  it('does not let user B continue user A conversation', async () => {
    const { client } = createAiFake();
    const first = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [createMockProvider()] }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });
    const conversationId = first.data!.conversationId;

    const second = await answerQuestion({
      client,
      router: createAiRouter(config, { providers: [createMockProvider()] }),
      userId: USER_B,
      message: 'Continue that chat.',
      conversationId,
    });
    expect(second.error?.code).toBe('not_found');
  });

  it('refuses an empty or over-long message', async () => {
    const { client } = createAiFake();
    const router = createAiRouter(config, { providers: [createMockProvider()] });
    expect((await answerQuestion({ client, router, userId: USER_A, message: '   ' })).error?.code).toBe(
      'invalid_input',
    );
    expect(
      (await answerQuestion({ client, router, userId: USER_A, message: 'x'.repeat(2001) })).error?.code,
    ).toBe('invalid_input');
  });
});

describe('draft question parsing', () => {
  it('keeps a valid question and drops an invented page number', () => {
    const parsed = parseDraftPayload(
      JSON.stringify([
        {
          stem: 'Which body protects fundamental rights?',
          options: ['The courts', 'The police', 'The army', 'A committee'],
          correctPositions: [1],
          explanation: 'The courts protect them.',
          pageNumbers: [1, 99],
        },
      ]),
      [1],
    );
    expect(parsed.candidates).toHaveLength(1);
    expect(parsed.candidates[0]?.pageNumbers).toEqual([1]);
    expect(parsed.rejected).toBe(0);
  });

  it('rejects missing options, a bad key and a duplicate stem', () => {
    const parsed = parseDraftPayload(
      JSON.stringify([
        { stem: 'Short', options: [], correctPositions: [1] },
        {
          stem: 'A valid stem here',
          options: ['One', 'Two'],
          correctPositions: [5],
        },
        {
          stem: 'A valid stem here',
          options: ['One', 'Two'],
          correctPositions: [1],
        },
        {
          stem: 'A valid stem here',
          options: ['One', 'Two'],
          correctPositions: [1],
        },
      ]),
      [],
    );
    expect(parsed.candidates).toHaveLength(1);
    expect(parsed.rejected).toBe(3);
  });

  it('reads JSON inside a code fence', () => {
    const parsed = parseDraftPayload(
      '```json\n[{"stem":"A valid stem here","options":["One","Two"],"correctPositions":[1]}]\n```',
      [],
    );
    expect(parsed.candidates).toHaveLength(1);
  });
});

describe('generateDraftQuestions', () => {
  it('stores drafts in the AI draft table and never in the question bank', async () => {
    const { client, db } = createAiFake();
    const before = db.questions?.length ?? 0;
    const result = await generateDraftQuestions({
      client,
      router: createAiRouter(config, {
        providers: [
          fixedProvider(
            JSON.stringify([
              {
                stem: 'Which body protects fundamental rights?',
                options: ['The courts', 'The police', 'The army', 'A committee'],
                correctPositions: [1],
                explanation: 'The courts protect them.',
                pageNumbers: [1],
              },
            ]),
          ),
        ],
      }),
      userId: USER_A,
      documentId: null,
      topic: 'fundamental rights',
      count: 3,
      language: 'en',
    });

    expect(result.error).toBeNull();
    expect(result.data?.drafts).toHaveLength(1);
    expect(result.data?.drafts[0]?.status).toBe('draft');
    expect(result.data?.drafts[0]?.origin).toBe('ai_generated');
    expect(db.ai_generated_questions ?? []).toHaveLength(1);
    expect(db.questions?.length ?? 0).toBe(before);
  });

  it('saves nothing when the answer holds no usable question', async () => {
    const { client, db } = createAiFake();
    const result = await generateDraftQuestions({
      client,
      router: createAiRouter(config, { providers: [fixedProvider('I cannot help with that.')] }),
      userId: USER_A,
      documentId: null,
      topic: 'fundamental rights',
      count: 2,
      language: 'en',
    });
    expect(result.error?.code).toBe('processing_failed');
    expect(db.ai_generated_questions ?? []).toHaveLength(0);
  });
});
