import { describe, expect, it } from 'vitest';
import {
  createChapter,
  deleteDocumentById,
  deleteOriginalFile,
  loadDocumentBundle,
  processDocumentById,
  suggestChapters,
  uploadDocument,
} from '@modules/notes-intelligence/document-service';
import {
  changeNoteStatus,
  createChapterNotesDraft,
  createNote,
  createNoteRevision,
  mapDocumentToSyllabus,
  mapNoteToSyllabus,
  studyPackageForDocument,
  updateNote,
} from '@modules/notes-intelligence/note-service';
import { createOcrEngineFromEnv } from '@services/ocr';
import type { OcrEngine } from '@shared/types/extraction';
import { LIBRARY_LIMITS } from '@shared/constants/library';
import { buildTestPdf, createLibraryFake, FakeStorage } from './fake-library-supabase';

const USER = '11111111-1111-1111-1111-111111111111';
const OTHER_USER = '99999999-9999-9999-9999-999999999999';

const disabledOcr = createOcrEngineFromEnv({});

const workingOcr: OcrEngine = {
  id: 'fake',
  isAvailable: () => true,
  async extractText(request) {
    return {
      text: `Page ${request.pageNumber} was read by OCR. This sentence continues the paragraph so the page is not mistaken for a heading line.`,
      confidence: 0.95,
      engine: 'fake',
    };
  },
};

function pdf(): Uint8Array {
  return buildTestPdf(['Chapter 1 Introduction', '', 'Chapter 2 Matter']);
}

async function uploadOne(storage: FakeStorage) {
  const fake = createLibraryFake();
  const result = await uploadDocument(
    fake.client,
    USER,
    {
      fileName: 'Book.pdf',
      mimeType: 'application/pdf',
      bytes: pdf(),
      title: 'Book',
      description: 'A study book.',
    },
    { storage },
  );
  if (result.error) throw new Error(result.error.message);
  return { fake, document: result.data };
}

describe('upload', () => {
  it('stores the file privately and records its metadata', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);

    expect(fake.db.documents).toHaveLength(1);
    expect(document.userId).toBe(USER);
    expect(document.title).toBe('Book');
    expect(document.originalFilename).toBe('Book.pdf');
    expect(document.sourceFormat).toBe('pdf');
    expect(document.fileSizeBytes).toBe(pdf().length);
    expect(document.status).toBe('uploaded');
    expect(document.storagePath).toBe(`${USER}/${document.id}.pdf`);
    expect(storage.files.has(document.storagePath!)).toBe(true);
  });

  it('rejects a file whose bytes do not match its extension', async () => {
    const fake = createLibraryFake();
    const result = await uploadDocument(
      fake.client,
      USER,
      {
        fileName: 'Book.pdf',
        mimeType: 'application/pdf',
        bytes: new TextEncoder().encode('plain text'),
      },
      { storage: new FakeStorage() },
    );
    expect(result.error?.code).toBe('unsupported_format');
    expect(fake.db.documents).toHaveLength(0);
  });

  it('refuses an upload when the original-file quota is full', async () => {
    const fake = createLibraryFake({
      documents: [
        {
          id: 'existing',
          user_id: USER,
          storage_path: `${USER}/existing.pdf`,
          file_size_bytes: LIBRARY_LIMITS.storageQuotaBytes,
          status: 'completed',
        },
      ],
    });

    const result = await uploadDocument(
      fake.client,
      USER,
      { fileName: 'Book.pdf', mimeType: 'application/pdf', bytes: pdf() },
      { storage: new FakeStorage() },
    );
    expect(result.error?.code).toBe('quota_exceeded');
  });
});

describe('processing', () => {
  it('extracts page text, keeps page numbers, and flags a page that needs OCR', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);

    const result = await processDocumentById(fake.client, USER, document.id, {
      deps: { storage, ocr: disabledOcr },
    });

    expect(result.error).toBeNull();
    expect(result.data?.status).toBe('partially_processed');
    const pages = fake.db.document_pages ?? [];
    expect(pages.map((page) => page.page_number)).toEqual([1, 2, 3]);
    expect(pages[0]?.text_content).toContain('Chapter 1 Introduction');
    expect(pages[1]?.status).toBe('failed');
    expect(pages[1]?.error_code).toBe('ocr_unavailable');
    expect(pages[2]?.status).toBe('extracted');
    expect(fake.db.document_processing_sections).toHaveLength(1);
    expect(fake.db.documents?.[0]?.status).toBe('partially_processed');
    expect(fake.db.documents?.[0]?.progress_percent).toBe(67);
  });

  it('retries only the failed page and completes the document', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: disabledOcr } });

    const retry = await processDocumentById(fake.client, USER, document.id, {
      retryFailedOnly: true,
      deps: { storage, ocr: workingOcr },
    });

    expect(retry.error).toBeNull();
    expect(retry.data?.status).toBe('completed');
    expect(fake.db.document_pages).toHaveLength(3);
    const pageTwo = fake.db.document_pages?.find((page) => page.page_number === 2);
    expect(pageTwo?.extraction_method).toBe('ocr');
    expect(pageTwo?.needs_review).toBe(false);
  });

  it('refuses a retry when nothing failed', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const retry = await processDocumentById(fake.client, USER, document.id, {
      retryFailedOnly: true,
      deps: { storage, ocr: workingOcr },
    });
    expect(retry.error?.code).toBe('conflict');
  });

  it('does not expose another user’s document', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);

    const other = await processDocumentById(fake.client, OTHER_USER, document.id, {
      deps: { storage, ocr: workingOcr },
    });
    expect(other.error?.code).toBe('not_found');

    const bundle = await loadDocumentBundle(fake.client, OTHER_USER, document.id);
    expect(bundle.error?.code).toBe('not_found');
  });
});

describe('chapters and notes', () => {
  it('suggests chapters from headings and keeps them unconfirmed', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const result = await suggestChapters(fake.client, USER, document.id);
    expect(result.error).toBeNull();
    expect(result.data?.length).toBeGreaterThan(0);
    expect(result.data?.[0]?.status).toBe('suggested');
    expect(result.data?.[0]?.origin).toBe('detected');
    expect(result.data?.[0]?.pageEnd).toBe(2);

    const again = await suggestChapters(fake.client, USER, document.id);
    expect(again.error?.code).toBe('conflict');
  });

  it('builds a chapter-notes draft with a page reference for every source page', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const chapter = await createChapter(fake.client, USER, document.id, {
      title: 'Chapter 1 Introduction',
      pageStart: 1,
      pageEnd: 2,
      origin: 'manual',
    });
    expect(chapter.error).toBeNull();

    const draft = await createChapterNotesDraft(fake.client, USER, chapter.data!.id);
    expect(draft.error).toBeNull();
    expect(draft.data?.status).toBe('generated');
    expect(draft.data?.generationSource).toBe('deterministic');
    expect(draft.data?.body).toContain('[पृष्ठ 1]');

    const sources = fake.db.study_note_sources ?? [];
    expect(sources.map((source) => source.page_number)).toEqual([1, 2]);
    expect(sources.every((source) => typeof source.excerpt === 'string')).toBe(true);
  });

  it('keeps a source excerpt on a hand-written note', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const created = await createNote(fake.client, USER, {
      documentId: document.id,
      chapterId: null,
      sectionId: null,
      kind: 'freeform',
      title: 'मेरो नोट',
      body: 'नेपालको संविधान',
      language: 'ne',
      generationSource: 'manual',
      sourcePages: [{ pageNumber: 1, chapterId: null, excerpt: null }],
      syllabusTopicId: null,
    });
    expect(created.error).toBeNull();
    const source = (fake.db.study_note_sources ?? [])[0];
    expect(source?.page_number).toBe(1);
    expect(String(source?.excerpt)).toContain('Chapter 1');
  });

  it('needs a source page before a note can be approved', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const created = await createNote(fake.client, USER, {
      documentId: document.id,
      chapterId: null,
      sectionId: null,
      kind: 'freeform',
      title: 'No source',
      body: 'text',
      language: 'ne',
      generationSource: 'manual',
      sourcePages: [],
      syllabusTopicId: null,
    });
    // A note about a document needs a page reference at creation time.
    expect(created.error?.code).toBe('invalid_input');
  });

  it('approves a note, then refuses an edit and offers a revision instead', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const created = await createNote(fake.client, USER, {
      documentId: document.id,
      chapterId: null,
      sectionId: null,
      kind: 'freeform',
      title: 'Note',
      body: 'body',
      language: 'ne',
      generationSource: 'manual',
      sourcePages: [{ pageNumber: 1, chapterId: null, excerpt: null }],
      syllabusTopicId: null,
    });
    const noteId = created.data!.id;

    const review = await changeNoteStatus(fake.client, USER, noteId, 'needs_review');
    expect(review.error).toBeNull();
    const approved = await changeNoteStatus(fake.client, USER, noteId, 'approved');
    expect(approved.error).toBeNull();
    expect(approved.data?.approvedAt).not.toBeNull();

    const edit = await updateNote(fake.client, USER, noteId, { body: 'changed' });
    expect(edit.error?.code).toBe('conflict');

    const revision = await createNoteRevision(fake.client, USER, noteId);
    expect(revision.error).toBeNull();
    expect(revision.data?.status).toBe('draft');
    expect(revision.data?.revisionOfNoteId).toBe(noteId);
    expect(
      (fake.db.study_note_sources ?? []).filter((source) => source.note_id === revision.data?.id),
    ).toHaveLength(1);
    expect(fake.db.study_notes?.find((row) => row.id === noteId)?.body).toBe('body');
  });

  it('builds a study package per chapter with honest empty parts', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });
    const chapter = await createChapter(fake.client, USER, document.id, {
      title: 'Chapter 1',
      pageStart: 1,
      pageEnd: 2,
      origin: 'manual',
    });
    await createChapterNotesDraft(fake.client, USER, chapter.data!.id);

    const packages = await studyPackageForDocument(fake.client, USER, document.id);
    expect(packages.error).toBeNull();
    expect(packages.data).toHaveLength(1);
    const notesPart = packages.data![0]?.items.find((item) => item.kind === 'chapter_notes');
    expect(notesPart?.status).toBe('generated');
    expect(packages.data![0]?.items.find((item) => item.kind === 'flashcards')?.status).toBe(
      'missing',
    );
  });
});

describe('optional syllabus mapping', () => {
  it('maps and unmaps a document without touching its pages', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });
    const pageCountBefore = fake.db.document_pages?.length;

    const mapped = await mapDocumentToSyllabus(fake.client, USER, document.id, {
      syllabusTopicId: '33333333-3333-3333-3333-333333333333',
      syllabusMappingStatus: 'confirmed',
    });
    expect(mapped.error).toBeNull();
    expect(mapped.data?.syllabusMappingStatus).toBe('confirmed');

    const unmapped = await mapDocumentToSyllabus(fake.client, USER, document.id, {
      syllabusTopicId: null,
    });
    expect(unmapped.data?.syllabusMappingStatus).toBe('unmapped');
    expect(fake.db.document_pages?.length).toBe(pageCountBefore);
  });

  it('rejects a mapping that claims a state without a topic', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);

    const result = await mapDocumentToSyllabus(fake.client, USER, document.id, {
      syllabusTopicId: null,
      syllabusMappingStatus: 'confirmed',
    });
    expect(result.error?.code).toBe('invalid_input');
  });

  it('maps a note and keeps it readable when no topic exists', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const created = await createNote(fake.client, USER, {
      documentId: document.id,
      chapterId: null,
      sectionId: null,
      kind: 'freeform',
      title: 'Note',
      body: 'body',
      language: 'ne',
      generationSource: 'manual',
      sourcePages: [{ pageNumber: 1, chapterId: null, excerpt: null }],
      syllabusTopicId: null,
    });
    expect(created.data?.syllabusMappingStatus).toBe('unmapped');

    const mapped = await mapNoteToSyllabus(fake.client, USER, created.data!.id, {
      syllabusTopicId: '44444444-4444-4444-4444-444444444444',
    });
    expect(mapped.data?.syllabusMappingStatus).toBe('suggested');
  });
});

describe('retention and deletion', () => {
  it('keeps extracted pages and notes when the original file is deleted', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    await processDocumentById(fake.client, USER, document.id, { deps: { storage, ocr: workingOcr } });

    const removed = await deleteOriginalFile(fake.client, USER, document.id, { storage });
    expect(removed.error).toBeNull();
    expect(removed.data?.pageVerificationPossible).toBe(false);
    expect(storage.removed).toHaveLength(1);

    const row = fake.db.documents?.[0];
    expect(row?.storage_path).toBeNull();
    expect(row?.original_deleted_at).not.toBeNull();
    expect(fake.db.document_pages?.length).toBe(3);

    const reprocess = await processDocumentById(fake.client, USER, document.id, {
      deps: { storage, ocr: workingOcr },
    });
    expect(reprocess.error?.code).toBe('conflict');
  });

  it('stops the deletion when storage refuses, and keeps the record consistent', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);
    storage.failRemove = true;

    const removed = await deleteOriginalFile(fake.client, USER, document.id, { storage });
    expect(removed.error?.code).toBe('storage_unavailable');
    expect(fake.db.documents?.[0]?.storage_path).toBe(document.storagePath);
  });

  it('deletes the document and its file for its owner only', async () => {
    const storage = new FakeStorage();
    const { fake, document } = await uploadOne(storage);

    const other = await deleteDocumentById(fake.client, OTHER_USER, document.id, { storage });
    expect(other.error?.code).toBe('not_found');
    expect(storage.files.size).toBe(1);

    const removed = await deleteDocumentById(fake.client, USER, document.id, { storage });
    expect(removed.error).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(fake.db.documents).toHaveLength(0);
  });
});
