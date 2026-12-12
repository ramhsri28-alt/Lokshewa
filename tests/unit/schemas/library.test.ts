import { describe, expect, it } from 'vitest';
import {
  createChapterSchema,
  createNoteSchema,
  processDocumentSchema,
  updateDocumentSchema,
  updateNoteSchema,
} from '@shared/schemas/library';

describe('document API schemas', () => {
  it('accepts a title-only document update and rejects an empty one', () => {
    expect(updateDocumentSchema.safeParse({ title: 'New title' }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({ description: 'Only a description' }).success).toBe(true);
    expect(updateDocumentSchema.safeParse({}).success).toBe(false);
  });

  it('accepts an optional syllabus mapping and a cleared one', () => {
    expect(
      updateDocumentSchema.safeParse({ syllabusTopicId: null, syllabusMappingStatus: 'unmapped' })
        .success,
    ).toBe(true);
    expect(
      updateDocumentSchema.safeParse({
        syllabusTopicId: '11111111-1111-4111-8111-111111111111',
        syllabusMappingStatus: 'suggested',
      }).success,
    ).toBe(true);
  });

  it('rejects a page range that runs backwards', () => {
    expect(processDocumentSchema.safeParse({ pageStart: 5, pageEnd: 2 }).success).toBe(false);
    expect(processDocumentSchema.safeParse({ pageStart: 2, pageEnd: 5 }).success).toBe(true);
  });

  it('rejects a chapter range that runs backwards', () => {
    expect(
      createChapterSchema.safeParse({ title: 'Chapter 1', pageStart: 4, pageEnd: 2 }).success,
    ).toBe(false);
    expect(
      createChapterSchema.safeParse({ title: 'Chapter 1', pageStart: 2, pageEnd: 4 }).success,
    ).toBe(true);
  });
});

describe('note API schemas', () => {
  it('defaults a manual note to Nepali and to a freeform kind', () => {
    const parsed = createNoteSchema.parse({ title: 'Note' });
    expect(parsed.language).toBe('ne');
    expect(parsed.kind).toBe('freeform');
    expect(parsed.documentId).toBeNull();
    expect(parsed.sourcePages).toEqual([]);
  });

  it('rejects an unknown note kind', () => {
    expect(createNoteSchema.safeParse({ title: 'Note', kind: 'official_question' }).success).toBe(
      false,
    );
  });

  it('accepts a page reference list and rejects an empty update', () => {
    expect(
      updateNoteSchema.safeParse({ sourcePages: [{ pageNumber: 3, excerpt: 'text' }] }).success,
    ).toBe(true);
    expect(updateNoteSchema.safeParse({}).success).toBe(false);
  });

  it('rejects a note body above the stored limit', () => {
    expect(createNoteSchema.safeParse({ title: 'Note', body: 'x'.repeat(100001) }).success).toBe(
      false,
    );
  });
});
