import { describe, expect, it } from 'vitest';
import {
  dedupeSources,
  excerptAround,
  queryTokens,
  retrieveContext,
  scoreText,
} from '@modules/ai-assistant';
import {
  ACTIVE_ATTEMPT,
  createAiFake,
  DOC_A,
  DOC_B,
  SUBMITTED_ATTEMPT,
  USER_A,
  USER_B,
} from './fake-ai-supabase';

/**
 * Retrieval rules: ownership, real page references, duplicate handling and the
 * answer-key boundary around an open attempt.
 */

describe('query helpers', () => {
  it('keeps content words and drops stop words', () => {
    expect(queryTokens('Explain the fundamental rights of Nepal')).toEqual([
      'fundamental',
      'rights',
      'nepal',
    ]);
  });

  it('scores a text by matching words', () => {
    expect(scoreText('fundamental rights in nepal', ['fundamental', 'rights'])).toBe(2);
    expect(scoreText('something else', ['fundamental'])).toBe(0);
  });

  it('cuts a long excerpt without splitting a word in the middle', () => {
    const text = 'word '.repeat(400);
    const excerpt = excerptAround(text, ['word'], 100);
    expect(excerpt.length).toBeLessThanOrEqual(101);
  });

  it('drops a repeated reference and a repeated excerpt', () => {
    const base = {
      sourceType: 'document_page' as const,
      documentId: DOC_A,
      documentTitle: 'Doc',
      noteId: null,
      questionId: null,
      memoryId: null,
      score: 1,
      verified: true,
      reviewState: null,
    };
    const kept = dedupeSources([
      { ...base, sourceId: 'p1', pageNumber: 1, excerpt: 'a'.repeat(50) },
      { ...base, sourceId: 'p1', pageNumber: 1, excerpt: 'a'.repeat(50) },
      { ...base, sourceId: 'p2', pageNumber: 2, excerpt: 'b'.repeat(50) },
    ]);
    expect(kept).toHaveLength(2);
  });
});

describe('document retrieval', () => {
  it('reads only the signed-in user documents', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'Explain fundamental rights', {
      include: { notes: false, questions: false, results: false, memories: false },
    });
    expect(result.error).toBeNull();
    const sources = result.data?.sources ?? [];
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((source) => source.documentId === DOC_A)).toBe(true);
    expect(sources.some((source) => source.documentId === DOC_B)).toBe(false);
  });

  it('gives the real page number and marks the extraction state', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'fundamental rights', {
      include: { notes: false, questions: false, results: false, memories: false },
    });
    const page = result.data?.sources.find((source) => source.sourceType === 'document_page');
    expect(page?.pageNumber).toBe(1);
    expect(page?.verified).toBe(true);
    expect(page?.reviewState).toBe('text_layer');
    expect(result.data?.contextText).toContain('page 1');
  });

  it('refuses a focused document that belongs to another user', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'fundamental rights', {
      documentId: DOC_B,
      include: { notes: false, questions: false, results: false, memories: false },
    });
    expect(result.data?.sources).toHaveLength(0);
    expect(result.data?.notes.join(' ')).toMatch(/not in your library/);
  });

  it('says so when a document has no extracted text', async () => {
    const { client } = createAiFake({ document_pages: [] });
    const result = await retrieveContext(client, USER_A, 'fundamental rights', {
      documentId: DOC_A,
      include: { notes: false, questions: false, results: false, memories: false },
    });
    expect(result.data?.sources).toHaveLength(0);
    expect(result.data?.notes.join(' ')).toMatch(/no extracted page text/);
  });
});

describe('notes, questions and results', () => {
  it('uses an approved note without inventing a page', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'fundamental rights summary', {
      include: { documents: false, questions: false, results: false, memories: false },
    });
    const note = result.data?.sources.find((source) => source.sourceType === 'study_note');
    expect(note?.pageNumber).toBeNull();
    expect(note?.reviewState).toBe('approved');
  });

  it('reads only approved questions and sends no answer key', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'which body protects fundamental rights', {
      include: { documents: false, notes: false, results: false, memories: false },
    });
    const question = result.data?.sources.find((source) => source.sourceType === 'question');
    expect(question?.reviewState).toBe('approved');
    expect(question?.excerpt).toContain('The courts');
    expect(result.data?.contextText).not.toContain('correct');
  });

  it('reads a submitted result and reports the right answer', async () => {
    const { client } = createAiFake();
    const result = await retrieveContext(client, USER_A, 'my wrong answers', {
      include: { documents: false, notes: false, questions: false, memories: false },
    });
    const attempt = result.data?.sources.find((source) => source.sourceType === 'examination_result');
    expect(attempt?.reviewState).toBe('submitted');
    expect(attempt?.excerpt).toContain('correct 1');
  });

  it('never reads the result rows of an open attempt', async () => {
    // The active attempt has its own result row. Only the submitted attempt
    // may appear, even though both rows exist in the table.
    const { client: seeded } = createAiFake({
      practice_attempt_results: [
        {
          id: 'result-submitted',
          attempt_id: SUBMITTED_ATTEMPT,
          question_reference: 'q-1',
          question_id: null,
          question_version_id: null,
          answered: true,
          is_correct: false,
          selected_options: ['2'],
          correct_positions: [1],
          awarded_marks: 0,
          created_at: '2026-12-03T01:00:00.000Z',
        },
        {
          id: 'leak',
          attempt_id: ACTIVE_ATTEMPT,
          question_reference: 'q-9',
          question_id: null,
          question_version_id: null,
          answered: true,
          is_correct: true,
          selected_options: ['1'],
          correct_positions: [1],
          awarded_marks: 1,
          created_at: '2026-12-04T00:00:00.000Z',
        },
      ],
    });
    const result = await retrieveContext(seeded, USER_A, 'wrong answers', {
      include: { documents: false, notes: false, questions: false, memories: false },
    });
    const attempts =
      result.data?.sources.filter((source) => source.sourceType === 'examination_result') ?? [];
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.sourceId).toBe(SUBMITTED_ATTEMPT);
  });

  it('keeps user B away from user A material', async () => {
    const { client } = createAiFake();
    const forB = await retrieveContext(client, USER_B, 'fundamental rights', {
      include: { notes: false, questions: false, results: false, memories: false },
    });
    expect(forB.data?.sources.every((source) => source.documentId === DOC_B)).toBe(true);
    expect(forB.data?.sources.some((source) => source.documentId === DOC_A)).toBe(false);
  });
});
