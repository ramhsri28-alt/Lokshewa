import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import {
  LIBRARY_LIMITS,
} from '../../shared/constants/library';
import type {
  Document,
  DocumentChapter,
  DocumentPage,
  DocumentSection,
  NoteSource,
  ProcessingSection,
  StorageUsage,
  StudyNote,
} from '../../shared/types/library';
import type { DocumentStorage } from '../../services/storage/document-storage';
import { createSupabaseDocumentStorage } from '../../services/storage/document-storage';
import { findDefaultExtractor } from '../../services/documents/text-extractor';
import type { OcrEngine } from '../../shared/types/extraction';
import { createOcrEngineFromEnv, ocrStatus } from '../../services/ocr';
import { createOwnerAwareOcrEngine } from './ai-ocr';
import { generateAiNote, saveExtractedTextToNote } from './note-service';
import { getAiOwnerSettings } from '../../services/database/ai-settings-repository';
import {
  deleteChapterRow,
  deleteDocumentRow,
  deleteDocumentSectionRow,
  documentStorageUsage,
  getChapterForUser,
  getDocumentForUser,
  getPage,
  insertChapter,
  insertDocument,
  insertDocumentSection,
  insertProcessingSections,
  listChapters,
  listDocumentSections,
  listDocumentsForUser,
  listMappingTopicOptions,
  listPages,
  listProcessingSections,
  saveCorrectedPage,
  updateChapterRow,
  updateDocumentRow,
  updateDocumentSectionRow,
  updateProcessingSection,
  upsertPages,
} from '../../services/database/documents-repository';
import { listNotesForUser, listSourcesForNotes } from '../../services/database/notes-repository';
import type { CreateChapterInput, CreateDocumentSectionInput, UpdateChapterInput } from '../../shared/schemas/library';
import { buildStoragePath, validateUpload } from './formats';
import { detectChapters } from './chapter-detection';
import {
  processDocument,
  type DocumentProgressPatch,
  type ExtractedPage,
  type PipelineStore,
  type ProcessResult,
  type SectionPatch,
} from './pipeline';
import {
  deriveDocumentStatus,
  progressPercent,
  selectPagesForRetry,
  summarizePages,
} from './chunking';

/** Document upload, processing, chapter organization and deletion. */

function fail<T>(code: ApiError['code'], message: string): ApiResult<T> {
  return { data: null, error: { code, message } };
}

function toApiError(error: unknown, fallback: string): ApiError {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const code = (error as { code?: unknown }).code;
    const message = (error as { message?: unknown }).message;
    if (typeof code === 'string' && typeof message === 'string') {
      return { code: code as ApiError['code'], message };
    }
  }
  return { code: 'processing_failed', message: fallback };
}

// ---- Upload ---------------------------------------------------------------

export interface UploadDocumentInput {
  fileName: string;
  mimeType: string | null;
  bytes: Uint8Array;
  title?: string | null;
  description?: string | null;
}

export interface DocumentServiceDeps {
  storage?: DocumentStorage;
  ocr?: OcrEngine;
}

function defaultTitle(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[a-z0-9]+$/i, '');
  const cleaned = withoutExtension.replace(/[_-]+/g, ' ').trim();
  return (cleaned || fileName).slice(0, LIBRARY_LIMITS.titleMaxLength);
}

export async function uploadDocument(
  client: SupabaseClient,
  userId: string,
  input: UploadDocumentInput,
  deps: DocumentServiceDeps = {},
): Promise<ApiResult<Document>> {
  const validation = validateUpload({
    fileName: input.fileName,
    declaredMimeType: input.mimeType,
    size: input.bytes.length,
    bytes: input.bytes,
  });
  if (!validation.ok) {
    const code: ApiError['code'] =
      validation.code === 'file_too_large'
        ? 'file_too_large'
        : validation.code === 'empty_file'
          ? 'invalid_input'
          : 'unsupported_format';
    return fail(code, validation.message);
  }

  const usage = await documentStorageUsage(client, userId);
  if (usage.error) return { data: null, error: usage.error };
  if (usage.data && usage.data.originalBytes + validation.size > usage.data.quotaBytes) {
    return fail(
      'quota_exceeded',
      'The storage quota for original files is full. Delete an original file before uploading another.',
    );
  }

  const title = (input.title ?? '').trim() || defaultTitle(validation.fileName);
  const description = (input.description ?? '').trim() || null;
  const documentId = crypto.randomUUID();
  const storagePath = buildStoragePath(userId, documentId, validation.format);
  const storage = deps.storage ?? createSupabaseDocumentStorage(client);

  const uploaded = await storage.upload(storagePath, input.bytes, validation.mimeType);
  if (uploaded.error) return { data: null, error: uploaded.error };

  const inserted = await insertDocument(client, {
    id: documentId,
    userId,
    title,
    description,
    originalFilename: validation.fileName,
    storagePath,
    mimeType: validation.mimeType,
    sourceFormat: validation.format,
    fileSizeBytes: validation.size,
  });

  if (inserted.error) {
    // The row is the source of truth. Remove the object so no orphan file stays.
    await storage.remove(storagePath);
    return { data: null, error: inserted.error };
  }

  return inserted;
}

// ---- Pipeline store -------------------------------------------------------

function createRepositoryPipelineStore(
  client: SupabaseClient,
  userId: string,
  documentId: string,
): PipelineStore {
  const ensure = (error: ApiError | null): void => {
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
  };

  return {
    async updateDocument(patch: DocumentProgressPatch) {
      const result = await updateDocumentRow(client, userId, documentId, patch);
      ensure(result.error);
    },
    async saveSections(ranges) {
      const result = await insertProcessingSections(client, documentId, ranges);
      ensure(result.error);
    },
    async updateSection(sectionIndex: number, patch: SectionPatch) {
      const result = await updateProcessingSection(client, documentId, sectionIndex, patch);
      ensure(result.error);
    },
    async savePage(page: ExtractedPage) {
      const result = await upsertPages(client, documentId, [page]);
      ensure(result.error);
    },
    async listPageStates() {
      const result = await listPages(client, documentId);
      ensure(result.error);
      return (result.data ?? []).map((page) => ({ pageNumber: page.pageNumber, status: page.status }));
    },
  };
}

// ---- Processing -----------------------------------------------------------

export interface ProcessOptions {
  pageStart?: number | null;
  pageEnd?: number | null;
  retryFailedOnly?: boolean;
  chunkSize?: number;
  noteTopic?: string | null;
  autoSaveNotes?: boolean;
  deps?: DocumentServiceDeps;
}

/**
 * Read the private file, extract its pages in chunks, and record progress.
 * Safe to call twice: pages are upserted and only failed pages are retried.
 */
export async function processDocumentById(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  options: ProcessOptions = {},
): Promise<ApiResult<ProcessResult>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const document = documentResult.data;
  if (!document) return fail('not_found', 'That document was not found.');

  if (document.status === 'processing') {
    return fail('conflict', 'This document is already being processed.');
  }
  if (!document.storagePath) {
    return fail(
      'conflict',
      'The original file was deleted, so the document cannot be processed again. Extracted pages and notes are kept.',
    );
  }

  const storage = options.deps?.storage ?? createSupabaseDocumentStorage(client);
  const downloaded = await storage.download(document.storagePath);
  if (downloaded.error) {
    await updateDocumentRow(client, userId, documentId, {
      status: 'failed',
      errorCode: downloaded.error.code,
      errorMessage: downloaded.error.message,
    });
    return { data: null, error: downloaded.error };
  }

  const extractor = findDefaultExtractor(document.sourceFormat);
  if (!extractor) {
    return fail('unsupported_format', 'No extractor supports this file format.');
  }

  const pagesResult = await listPages(client, documentId);
  if (pagesResult.error) return { data: null, error: pagesResult.error };
  const failedPages = selectPagesForRetry(
    (pagesResult.data ?? []).map((page) => ({ pageNumber: page.pageNumber, status: page.status })),
  );

  if (options.retryFailedOnly && failedPages.length === 0) {
    return fail('conflict', 'No failed page needs a retry.');
  }

  const ocr = options.deps?.ocr ?? createOwnerAwareOcrEngine(client, userId);
  const source = {
    bytes: downloaded.data,
    mimeType: document.mimeType,
    fileName: document.originalFilename,
    format: document.sourceFormat,
  };

  let session;
  try {
    session = await extractor.open(source);
  } catch (error) {
    const apiError = toApiError(error, 'The file could not be opened.');
    await updateDocumentRow(client, userId, documentId, {
      status: 'failed',
      errorCode: apiError.code,
      errorMessage: apiError.message,
    });
    return { data: null, error: apiError };
  }

  try {
    const result = await processDocument({
      store: createRepositoryPipelineStore(client, userId, documentId),
      source,
      session,
      ocr,
      pageStart: options.pageStart ?? null,
      pageEnd: options.pageEnd ?? null,
      onlyFailedPages: options.retryFailedOnly ? failedPages : null,
      chunkSize: options.chunkSize,
    });

    // Save extracted text into notes when requested. A save failure must not
    // turn a successful extraction into a failed document.
    try {
      const shouldAutoSave = options.noteTopic !== undefined || options.autoSaveNotes === true;
      if (shouldAutoSave) {
        const pagesResult = await listPages(client, documentId);
      const extractedPages = (pagesResult.data ?? [])
        .filter((page) => page.status === 'extracted' && page.textContent.trim().length > 0)
        .map((page) => ({ pageNumber: page.pageNumber, text: page.textContent, extractionMethod: page.extractionMethod }));
      const pagesToSave =
        options.noteTopic !== undefined
          ? extractedPages
          : extractedPages.filter((page) => page.extractionMethod === 'ocr');
        if (pagesToSave.length > 0) {
          const savedNote = await saveExtractedTextToNote({
            client,
            userId,
            documentId,
            topic: options.noteTopic ?? null,
            documentTitle: document.title,
            pages: pagesToSave,
          });
          // Generate an AI study note automatically when the owner has saved an
          // AI provider. Without a saved provider, the note stays as OCR text.
          if (savedNote.data?.id) {
            try {
              const settings = await getAiOwnerSettings(client, userId);
              if (settings.data) {
                await generateAiNote(client, userId, savedNote.data.id);
              }
            } catch {
              // Keep extraction successful even if AI generation fails.
            }
          }
        }
      }
    } catch {
      // Keep the extraction result even if the note save fails.
    }

    return { data: result, error: null };
  } catch (error) {
    const apiError = toApiError(error, 'Processing stopped before every page was read.');
    await updateDocumentRow(client, userId, documentId, {
      status: 'failed',
      errorCode: apiError.code,
      errorMessage: apiError.message,
      processingFinishedAt: new Date().toISOString(),
    });
    return { data: null, error: apiError };
  } finally {
    await session.close().catch(() => undefined);
  }
}

// ---- Read views -----------------------------------------------------------

export interface DocumentBundle {
  document: Document;
  pages: DocumentPage[];
  processingSections: ProcessingSection[];
  chapters: DocumentChapter[];
  chapterSections: DocumentSection[];
  notes: StudyNote[];
  noteSources: NoteSource[];
  storage: StorageUsage;
  ocr: ReturnType<typeof ocrStatus>;
  mappingTopics: { id: string; title: string; chapterTitle: string; subjectTitle: string; paperId: string }[];
  pageVerificationPossible: boolean;
}

export async function loadDocumentBundle(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  deps: DocumentServiceDeps = {},
): Promise<ApiResult<DocumentBundle>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const document = documentResult.data;
  if (!document) return fail('not_found', 'That document was not found.');

  const [pages, sections, chapters, chapterSections, notes, storage, topics] = await Promise.all([
    listPages(client, documentId),
    listProcessingSections(client, documentId),
    listChapters(client, documentId),
    listDocumentSections(client, documentId),
    listNotesForUser(client, userId, { documentId }),
    documentStorageUsage(client, userId),
    listMappingTopicOptions(client),
  ]);

  const firstError =
    pages.error ?? sections.error ?? chapters.error ?? chapterSections.error ?? notes.error ?? storage.error ?? topics.error;
  if (firstError) return { data: null, error: firstError };

  const noteRows = notes.data ?? [];
  const sources = await listSourcesForNotes(
    client,
    noteRows.map((note) => note.id),
  );
  if (sources.error) return { data: null, error: sources.error };

  return {
    data: {
      document,
      pages: pages.data ?? [],
      processingSections: sections.data ?? [],
      chapters: chapters.data ?? [],
      chapterSections: chapterSections.data ?? [],
      notes: noteRows,
      noteSources: sources.data ?? [],
      storage: storage.data ?? {
        originalFileCount: 0,
        originalBytes: 0,
        quotaBytes: LIBRARY_LIMITS.storageQuotaBytes,
      },
      ocr: ocrStatus(deps.ocr ?? createOwnerAwareOcrEngine(client, userId)),
      mappingTopics: topics.data ?? [],
      pageVerificationPossible: document.originalDeletedAt === null,
    },
    error: null,
  };
}

export async function listDocuments(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<{ documents: Document[]; storage: StorageUsage }>> {
  const [documents, storage] = await Promise.all([
    listDocumentsForUser(client, userId),
    documentStorageUsage(client, userId),
  ]);
  if (documents.error) return { data: null, error: documents.error };
  if (storage.error) return { data: null, error: storage.error };
  return { data: { documents: documents.data ?? [], storage: storage.data! }, error: null };
}

export async function signedFileUrl(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  deps: DocumentServiceDeps = {},
): Promise<ApiResult<string>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const document = documentResult.data;
  if (!document) return fail('not_found', 'That document was not found.');
  if (!document.storagePath) {
    return fail('conflict', 'The original file was deleted. Extracted text is still available.');
  }
  const storage = deps.storage ?? createSupabaseDocumentStorage(client);
  return storage.signedUrl(document.storagePath);
}

// ---- Page correction ------------------------------------------------------

export async function correctPage(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  pageNumber: number,
  textContent: string,
): Promise<ApiResult<DocumentPage>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  if (!documentResult.data) return fail('not_found', 'That document was not found.');

  const existing = await getPage(client, documentId, pageNumber);
  if (existing.error) return { data: null, error: existing.error };
  if (!existing.data) return fail('not_found', 'That page was not found.');

  const saved = await saveCorrectedPage(client, documentId, pageNumber, textContent);
  if (saved.error) return { data: null, error: saved.error };

  // A manual correction can turn a failed page into a usable one.
  const pages = await listPages(client, documentId);
  if (pages.error) return { data: null, error: pages.error };
  const summary = summarizePages(
    (pages.data ?? []).map((page) => ({ pageNumber: page.pageNumber, status: page.status })),
  );
  const status = deriveDocumentStatus(summary);
  await updateDocumentRow(client, userId, documentId, {
    status,
    pagesProcessed: summary.extracted,
    progressPercent: progressPercent(summary.extracted, summary.total),
    errorMessage: null,
    errorCode: null,
  });

  return saved;
}

// ---- Chapters -------------------------------------------------------------

export async function suggestChapters(
  client: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<ApiResult<DocumentChapter[]>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  if (!documentResult.data) return fail('not_found', 'That document was not found.');

  const pages = await listPages(client, documentId);
  if (pages.error) return { data: null, error: pages.error };
  const extracted = (pages.data ?? []).filter((page) => page.status === 'extracted');

  const detected = detectChapters(
    extracted.map((page) => ({ pageNumber: page.pageNumber, text: page.textContent })),
  );
  if (detected.length === 0) {
    return fail(
      'conflict',
      'No chapter heading was found in the extracted text. A chapter can be created by hand instead.',
    );
  }

  const existing = await listChapters(client, documentId);
  if (existing.error) return { data: null, error: existing.error };
  const knownStarts = new Set((existing.data ?? []).map((chapter) => chapter.pageStart));

  const created: DocumentChapter[] = [];
  let position = (existing.data?.length ?? 0) + 1;
  for (const candidate of detected) {
    if (knownStarts.has(candidate.pageStart)) continue;
    const inserted = await insertChapter(client, {
      documentId,
      userId,
      title: candidate.title,
      position,
      pageStart: candidate.pageStart,
      pageEnd: candidate.pageEnd,
      origin: 'detected',
      status: 'suggested',
    });
    if (inserted.error) return { data: null, error: inserted.error };
    created.push(inserted.data!);
    position += 1;
  }

  if (created.length === 0) {
    return fail('conflict', 'Every detected chapter has already been added.');
  }
  return { data: created, error: null };
}

export async function createChapter(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  input: CreateChapterInput,
): Promise<ApiResult<DocumentChapter>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const document = documentResult.data;
  if (!document) return fail('not_found', 'That document was not found.');

  const upper = document.pageCount ?? LIBRARY_LIMITS.pageCountMax;
  if (input.pageEnd > upper) {
    return fail('invalid_input', `This document has ${upper} page(s).`);
  }

  const existing = await listChapters(client, documentId);
  if (existing.error) return { data: null, error: existing.error };

  return insertChapter(client, {
    documentId,
    userId,
    title: input.title,
    position: (existing.data?.length ?? 0) + 1,
    pageStart: input.pageStart,
    pageEnd: input.pageEnd,
    origin: input.origin,
    status: input.origin === 'detected' ? 'suggested' : 'confirmed',
    syllabusTopicId: input.syllabusTopicId ?? null,
  });
}

export async function updateChapter(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
  patch: UpdateChapterInput,
): Promise<ApiResult<DocumentChapter>> {
  const chapter = await getChapterForUser(client, userId, chapterId);
  if (chapter.error) return { data: null, error: chapter.error };
  if (!chapter.data) return fail('not_found', 'That chapter was not found.');

  const pageStart = patch.pageStart ?? chapter.data.pageStart;
  const pageEnd = patch.pageEnd ?? chapter.data.pageEnd;
  if (pageEnd < pageStart) {
    return fail('invalid_input', 'The last page must not be before the first page.');
  }

  const documentResult = await getDocumentForUser(client, userId, chapter.data.documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const upper = documentResult.data?.pageCount ?? LIBRARY_LIMITS.pageCountMax;
  if (pageEnd > upper) return fail('invalid_input', `This document has ${upper} page(s).`);

  return updateChapterRow(client, userId, chapterId, {
    title: patch.title,
    pageStart: patch.pageStart,
    pageEnd: patch.pageEnd,
    status: patch.status,
    syllabusTopicId: patch.syllabusTopicId,
    syllabusMappingStatus: patch.syllabusMappingStatus,
  });
}

export async function removeChapter(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
): Promise<ApiResult<{ id: string }>> {
  return deleteChapterRow(client, userId, chapterId);
}

export async function createDocumentSection(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
  input: CreateDocumentSectionInput,
): Promise<ApiResult<DocumentSection>> {
  const chapter = await getChapterForUser(client, userId, chapterId);
  if (chapter.error) return { data: null, error: chapter.error };
  if (!chapter.data) return fail('not_found', 'That chapter was not found.');

  if (input.pageStart < chapter.data.pageStart || input.pageEnd > chapter.data.pageEnd) {
    return fail(
      'invalid_input',
      `A section must stay inside chapter pages ${chapter.data.pageStart}-${chapter.data.pageEnd}.`,
    );
  }

  const sections = await listDocumentSections(client, chapter.data.documentId);
  if (sections.error) return { data: null, error: sections.error };
  const siblings = (sections.data ?? []).filter((section) => section.chapterId === chapterId);

  return insertDocumentSection(client, {
    chapterId,
    documentId: chapter.data.documentId,
    title: input.title,
    position: input.position ?? siblings.length + 1,
    pageStart: input.pageStart,
    pageEnd: input.pageEnd,
  });
}

async function chapterIdsForUser(
  client: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<ApiResult<string[]>> {
  const chapters = await listChapters(client, documentId);
  if (chapters.error) return { data: null, error: chapters.error };
  return { data: (chapters.data ?? []).map((chapter) => chapter.id), error: null };
}

export async function updateDocumentSection(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  sectionId: string,
  patch: { title?: string; pageStart?: number; pageEnd?: number; position?: number },
): Promise<ApiResult<DocumentSection>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  if (!documentResult.data) return fail('not_found', 'That document was not found.');

  const ids = await chapterIdsForUser(client, userId, documentId);
  if (ids.error) return { data: null, error: ids.error };

  return updateDocumentSectionRow(client, ids.data!, sectionId, patch);
}

export async function removeDocumentSection(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  sectionId: string,
): Promise<ApiResult<{ id: string }>> {
  const ids = await chapterIdsForUser(client, userId, documentId);
  if (ids.error) return { data: null, error: ids.error };
  return deleteDocumentSectionRow(client, ids.data!, sectionId);
}

// ---- Retention and deletion ----------------------------------------------

export interface DeletionSummary {
  documentId: string;
  originalFileRemoved: boolean;
  pagesKept: number;
  chaptersKept: number;
  notesKept: number;
  pageVerificationPossible: boolean;
}

/**
 * Remove the original file only. Extracted pages, chapters and notes stay, and
 * the document row records that exact page verification is no longer possible.
 * The file cannot be recovered.
 */
export async function deleteOriginalFile(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  deps: DocumentServiceDeps = {},
): Promise<ApiResult<DeletionSummary>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const document = documentResult.data;
  if (!document) return fail('not_found', 'That document was not found.');
  if (!document.storagePath) {
    return fail('conflict', 'The original file is already deleted.');
  }

  const storage = deps.storage ?? createSupabaseDocumentStorage(client);
  const removed = await storage.remove(document.storagePath);
  if (removed.error) return { data: null, error: removed.error };

  const updated = await updateDocumentRow(client, userId, documentId, {
    storagePath: null,
    originalDeletedAt: new Date().toISOString(),
    status: document.status === 'processing' ? 'partially_processed' : document.status,
    errorMessage: null,
    errorCode: null,
  });
  if (updated.error) return { data: null, error: updated.error };

  const [pages, chapters, notes] = await Promise.all([
    listPages(client, documentId),
    listChapters(client, documentId),
    listNotesForUser(client, userId, { documentId }),
  ]);

  return {
    data: {
      documentId,
      originalFileRemoved: true,
      pagesKept: pages.data?.length ?? 0,
      chaptersKept: chapters.data?.length ?? 0,
      notesKept: notes.data?.length ?? 0,
      pageVerificationPossible: false,
    },
    error: null,
  };
}

/**
 * Delete one document and everything that belongs to it. The original file is
 * removed first; a storage failure stops the delete so no orphan object stays.
 */
export async function deleteDocumentById(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  deps: DocumentServiceDeps = {},
): Promise<ApiResult<{ id: string }>> {
  const documentResult = await getDocumentForUser(client, userId, documentId);
  if (documentResult.error) return { data: null, error: documentResult.error };
  const document = documentResult.data;
  if (!document) return fail('not_found', 'That document was not found.');

  if (document.storagePath) {
    const storage = deps.storage ?? createSupabaseDocumentStorage(client);
    const removed = await storage.remove(document.storagePath);
    if (removed.error) return { data: null, error: removed.error };
  }

  return deleteDocumentRow(client, userId, documentId);
}
