import { describe, expect, it } from 'vitest';
import { detectChapters, fallbackChapterTitle, pageExcerpt } from '@modules/notes-intelligence/chapter-detection';
import {
  buildExtractedNotesDraft,
  buildNoteRevision,
  canTransitionNote,
  isNoteEditable,
  requiresAiProvider,
  validateNote,
  validateNoteForApproval,
} from '@modules/notes-intelligence/notes';
import { buildStudyPackage, generationAvailability, packageStatusMessage } from '@modules/notes-intelligence/study-package';
import { resolveMappingStatus, validateMapping } from '@modules/notes-intelligence/syllabus-mapping';
import type { DocumentChapter, StudyNote } from '@shared/types/library';

function note(overrides: Partial<StudyNote> = {}): StudyNote {
  return {
    id: 'note-1',
    userId: 'user-1',
    documentId: 'document-1',
    chapterId: 'chapter-1',
    sectionId: null,
    kind: 'chapter_notes',
    title: 'अध्याय १',
    body: 'पाठ',
    language: 'ne',
    status: 'draft',
    generationSource: 'manual',
    generationProvider: null,
    aiModel: null,
    revisionOfNoteId: null,
    syllabusTopicId: null,
    syllabusMappingStatus: 'unmapped',
    approvedAt: null,
    rejectedAt: null,
    lastReviewedAt: null,
    createdAt: '2026-12-13T00:00:00.000Z',
    updatedAt: '2026-12-13T00:00:00.000Z',
    ...overrides,
  };
}

function chapter(overrides: Partial<DocumentChapter> = {}): DocumentChapter {
  return {
    id: 'chapter-1',
    documentId: 'document-1',
    userId: 'user-1',
    title: 'Chapter 1',
    position: 1,
    pageStart: 1,
    pageEnd: 4,
    origin: 'manual',
    status: 'confirmed',
    syllabusTopicId: null,
    syllabusMappingStatus: 'unmapped',
    createdAt: '2026-12-13T00:00:00.000Z',
    updatedAt: '2026-12-13T00:00:00.000Z',
    ...overrides,
  };
}

describe('chapter detection', () => {
  it('suggests chapters from real heading lines and keeps page ranges', () => {
    const detected = detectChapters([
      { pageNumber: 1, text: 'Chapter 1 Introduction\nSome body text.' },
      { pageNumber: 2, text: 'More body text without a heading.' },
      { pageNumber: 3, text: 'अध्याय २ पदार्थ' },
      { pageNumber: 4, text: 'Body of chapter two.' },
    ]);

    expect(detected).toHaveLength(2);
    expect(detected[0]).toMatchObject({
      title: 'Chapter 1 Introduction',
      pageStart: 1,
      pageEnd: 2,
      evidence: 'heading_keyword',
      confidence: 'strong',
    });
    expect(detected[1]).toMatchObject({ pageStart: 3, pageEnd: 4 });
  });

  it('finds no chapter when the text gives no evidence', () => {
    const detected = detectChapters([
      { pageNumber: 1, text: 'This is a normal paragraph. It has two sentences.' },
      { pageNumber: 2, text: 'Another normal paragraph, with more words in it.' },
    ]);
    expect(detected).toEqual([]);
  });

  it('does not create a one-page chapter from a single candidate', () => {
    expect(detectChapters([{ pageNumber: 1, text: 'Chapter 1' }])).toEqual([]);
  });

  it('uses a neutral page label rather than an invented title', () => {
    expect(fallbackChapterTitle(3, 3)).toBe('Page 3');
    expect(fallbackChapterTitle(3, 6)).toBe('Pages 3-6');
  });

  it('trims a page excerpt for the source trail', () => {
    expect(pageExcerpt('  a   b  ')).toBe('a b');
    expect(pageExcerpt('')).toBeNull();
  });
});

describe('note rules', () => {
  it('allows only the documented status changes', () => {
    expect(canTransitionNote('draft', 'needs_review')).toBe(true);
    expect(canTransitionNote('needs_review', 'approved')).toBe(true);
    expect(canTransitionNote('approved', 'draft')).toBe(false);
    expect(canTransitionNote('approved', 'rejected')).toBe(true);
    expect(canTransitionNote('rejected', 'draft')).toBe(true);
    expect(canTransitionNote('draft', 'approved')).toBe(false);
  });

  it('treats an approved note as read-only', () => {
    expect(isNoteEditable('approved')).toBe(false);
    expect(isNoteEditable('needs_review')).toBe(true);
    expect(isNoteEditable('rejected')).toBe(true);
  });

  it('requires a source page for a note about a document', () => {
    const missing = validateNote({ title: 'Title', body: 'x', documentId: 'd', sourcePages: [] });
    expect(missing.ok).toBe(false);

    const present = validateNote({
      title: 'Title',
      body: 'x',
      documentId: 'd',
      sourcePages: [{ pageNumber: 1 }],
    });
    expect(present.ok).toBe(true);
  });

  it('refuses to approve an empty note or one without a source', () => {
    expect(
      validateNoteForApproval({ body: '   ', documentId: 'd' }, [{ pageNumber: 1 }]).ok,
    ).toBe(false);
    expect(validateNoteForApproval({ body: 'text', documentId: 'd' }, []).ok).toBe(false);
    expect(validateNoteForApproval({ body: 'text', documentId: 'd' }, [{ pageNumber: 2 }]).ok).toBe(
      true,
    );
  });

  it('keeps approved content and builds a new revision instead', () => {
    const original = note({ status: 'approved', body: 'approved text' });
    const revision = buildNoteRevision(original, { body: 'new text' });

    expect(revision.status).toBe('draft');
    expect(revision.revisionOfNoteId).toBe(original.id);
    expect(revision.body).toBe('new text');
    expect(original.body).toBe('approved text');
  });

  it('builds a deterministic draft from page text with page markers', () => {
    const body = buildExtractedNotesDraft([
      { pageNumber: 2, text: '  पहिलो पृष्ठ  ' },
      { pageNumber: 3, text: '   ' },
      { pageNumber: 4, text: 'दोस्रो पृष्ठ' },
    ]);
    expect(body).toBe('[पृष्ठ 2]\nपहिलो पृष्ठ\n\n[पृष्ठ 4]\nदोस्रो पृष्ठ');
  });

  it('marks the AI-dependent parts as needing a provider', () => {
    expect(requiresAiProvider('chapter_notes')).toBe(false);
    expect(requiresAiProvider('flashcards')).toBe(true);
    expect(requiresAiProvider('predicted_questions')).toBe(true);
  });
});

describe('study package', () => {
  it('lists every part and links the note that exists', () => {
    const items = buildStudyPackage('document-1', chapter(), [
      note({ id: 'note-a', kind: 'chapter_notes', status: 'approved' }),
      note({ id: 'note-b', kind: 'flashcards', status: 'generated' }),
    ]);

    expect(items.items).toHaveLength(7);
    const notesItem = items.items.find((item) => item.kind === 'chapter_notes');
    expect(notesItem?.noteId).toBe('note-a');
    expect(notesItem?.status).toBe('approved');
    const flashcardItem = items.items.find((item) => item.kind === 'flashcards');
    expect(flashcardItem?.generationMode).toBe('ai_required');
    expect(items.items.find((item) => item.kind === 'mnemonics')?.status).toBe('missing');
  });

  it('says honestly what generation can do', () => {
    const availability = generationAvailability(false);
    expect(availability.deterministic).toContain('chapter_notes');
    expect(availability.aiRequired).toContain('predicted_questions');
    expect(availability.message).toContain('not configured');

    expect(packageStatusMessage([])).toContain('No study material');
    expect(packageStatusMessage([note({ status: 'approved' })])).toContain('1 approved');
  });
});

describe('optional syllabus mapping', () => {
  it('accepts an unmapped item without a topic', () => {
    expect(validateMapping({ syllabusTopicId: null, syllabusMappingStatus: 'unmapped' }).ok).toBe(true);
  });

  it('refuses a mapping state with no topic, and a topic marked unmapped', () => {
    expect(validateMapping({ syllabusTopicId: null, syllabusMappingStatus: 'confirmed' }).ok).toBe(false);
    expect(validateMapping({ syllabusTopicId: 'topic-1', syllabusMappingStatus: 'unmapped' }).ok).toBe(
      false,
    );
  });

  it('starts a new mapping as suggested and clears it with the topic', () => {
    expect(resolveMappingStatus({ syllabusTopicId: 'topic-1' }, 'unmapped')).toBe('suggested');
    expect(resolveMappingStatus({ syllabusTopicId: null }, 'confirmed')).toBe('unmapped');
    expect(
      resolveMappingStatus({ syllabusTopicId: 'topic-1', syllabusMappingStatus: 'confirmed' }, 'suggested'),
    ).toBe('confirmed');
  });
});
