import { describe, expect, it } from 'vitest';
import { answerQuestion, fitToContextBudget, retrieveContext } from '@modules/ai-assistant';
import { createAiRouter } from '@services/ai/router';
import { parseAiConfig } from '@services/ai/config';
import type { AiProvider } from '@services/ai/provider';
import type { AiGeneratedText, RetrievedSource } from '@shared/types/ai';
import { createAiFake, DOC_A, USER_A } from './fake-ai-supabase';

/**
 * Retrieval refinement: real relevance scores, a character budget and citation
 * numbers that point at the source the app really read.
 */

const config = { ...parseAiConfig({ NODE_ENV: 'test' }), enabled: true, retries: 0 };

function citingProvider(text: string): AiProvider {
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

function source(overrides: Partial<RetrievedSource> = {}): RetrievedSource {
  return {
    sourceType: 'document_page',
    sourceId: 'page-1',
    documentId: DOC_A,
    documentTitle: 'Constitution notes',
    pageNumber: 1,
    noteId: null,
    questionId: null,
    memoryId: null,
    excerpt: 'x'.repeat(300),
    score: 1,
    verified: true,
    reviewState: 'text_layer',
    ...overrides,
  };
}

describe('result relevance', () => {
  it('leaves out a submitted result when the question is unrelated', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'explain federalism', {
      include: { documents: false, notes: false, questions: false, memories: false },
    });
    expect(
      result.data?.sources.some((entry) => entry.sourceType === 'examination_result'),
    ).toBe(false);
  });

  it('uses the real keyword score, not a fixed value', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'my wrong answers', {
      include: { documents: false, notes: false, questions: false, memories: false },
    });
    const attempt = result.data?.sources.find(
      (entry) => entry.sourceType === 'examination_result',
    );
    expect(attempt?.score).toBeGreaterThanOrEqual(2);
  });
});

describe('context budget', () => {
  it('keeps the first source and skips one that does not fit', () => {
    const kept = fitToContextBudget([source(), source({ sourceId: 'page-2' })], 300);
    expect(kept).toHaveLength(1);
  });

  it('never sends more source text than the configured budget', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'fundamental rights nepal', {
      include: { questions: false, results: false, memories: false },
      contextMaxChars: 260,
    });
    expect(result.data?.sources).toHaveLength(1);
    expect(result.data?.sources[0]?.sourceType).toBe('document_page');
    expect(result.data?.contextText ?? '').not.toContain('Fundamental rights summary');
  });

  it('still reads the whole list with the default budget', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'fundamental rights nepal', {
      include: { questions: false, results: false, memories: false },
    });
    const types = (result.data?.sources ?? []).map((entry) => entry.sourceType);
    expect(types).toContain('document_page');
    expect(types).toContain('study_note');
  });
});

describe('memory sources', () => {
  it('sends only memory that matches the question', async () => {
    const base = {
      user_id: USER_A,
      content_key: 'weak_topic:x',
      confidence: null,
      verified: true,
      status: 'active',
      source_reference: null,
      source_document_id: null,
      last_confirmed_at: '2026-12-05T00:00:00.000Z',
      created_at: '2026-12-05T00:00:00.000Z',
      updated_at: '2026-12-05T00:00:00.000Z',
    };
    const { client } = createAiFake({
      ai_memories: [
        { ...base, id: 'mem-1', category: 'weak_topic', content: 'Weak in monetary policy.' },
        { ...base, id: 'mem-2', category: 'weak_topic', content: 'Prefers diagrams.' },
      ],
    });
    const result = await retrieveContext(client, USER_A, 'explain monetary policy', {
      include: { documents: false, notes: false, questions: false, results: false },
    });
    const memories = (result.data?.sources ?? []).filter((entry) => entry.sourceType === 'memory');
    expect(memories.map((entry) => entry.sourceId)).toEqual(['mem-1']);
    expect(memories[0]?.pageNumber).toBeNull();
  });
});

describe('citation attribution', () => {
  it('saves the page of the source the answer names', async () => {
    const { client, db } = createAiFake({
      study_notes: [],
      questions: [],
      question_options: [],
      practice_attempt_results: [],
      document_pages: [
        {
          id: 'page-a-1',
          document_id: DOC_A,
          page_number: 1,
          text_content: 'Fundamental rights are listed first in the Constitution of Nepal.',
          char_count: 60,
          extraction_method: 'text_layer',
          confidence: 0.95,
          needs_review: false,
          status: 'extracted',
          error_code: null,
          error_message: null,
          section_index: 0,
          created_at: '2026-12-01T00:00:00.000Z',
          updated_at: '2026-12-01T00:00:00.000Z',
        },
        {
          id: 'page-a-2',
          document_id: DOC_A,
          page_number: 2,
          text_content: 'Fundamental rights include equality and freedom under the Constitution.',
          char_count: 70,
          extraction_method: 'text_layer',
          confidence: 0.93,
          needs_review: true,
          status: 'extracted',
          error_code: null,
          error_message: null,
          section_index: 0,
          created_at: '2026-12-01T00:00:00.000Z',
          updated_at: '2026-12-01T00:00:00.000Z',
        },
      ],
    });

    const result = await answerQuestion({
      client,
      router: createAiRouter(config, {
        providers: [citingProvider('Equality is on page 2 [source 2].')],
      }),
      userId: USER_A,
      message: 'fundamental rights equality',
    });

    expect(result.error).toBeNull();
    const sources = result.data?.sources ?? [];
    expect(sources).toHaveLength(2);
    const second = sources[1];
    expect(second?.pageNumber).toBe(1);
    const citations = result.data?.message.citations ?? [];
    expect(citations).toHaveLength(1);
    expect(citations[0]?.pageNumber).toBe(second?.pageNumber);
    expect(citations[0]?.documentId).toBe(DOC_A);
    expect((db.ai_message_citations ?? [])[0]?.page_number).toBe(1);
  });

  it('ignores a citation number that has no source', async () => {
    const { client } = createAiFake();
    const result = await answerQuestion({
      client,
      router: createAiRouter(config, {
        providers: [citingProvider('As source 9 says.')],
      }),
      userId: USER_A,
      message: 'Explain fundamental rights.',
    });
    expect(result.error).toBeNull();
    expect(result.data?.message.citations).toHaveLength(0);
  });
});
