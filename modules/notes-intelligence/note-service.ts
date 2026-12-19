import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import { LIBRARY_LIMITS } from '../../shared/constants/library';
import type {
  DocumentChapter,
  MappingStatus,
  NoteSource,
  StudyNote,
  StudyPackage,
} from '../../shared/types/library';
import type { CreateNoteInput, NoteSourceInput, UpdateNoteInput } from '../../shared/schemas/library';
import {
  getChapterForUser,
  getDocumentForUser,
  listChapters,
  listPages,
  updateChapterRow,
  updateDocumentRow,
} from '../../services/database/documents-repository';
import { createOwnerAwareAiRouter } from '../ai-settings/resolve';
import type { AiRouter } from '../../services/ai/router';
import {
  deleteNoteRow,
  getNoteForUser,
  insertNote,
  listNotesForUser,
  listSourcesForNote,
  replaceNoteSources,
  updateNoteRow,
} from '../../services/database/notes-repository';
import { pageExcerpt } from './chapter-detection';
import {
  buildExtractedNotesDraft,
  buildNoteRevision,
  canTransitionNote,
  isNoteEditable,
  statusAfterEdit,
  validateNote,
  validateNoteForApproval,
} from './notes';
import { buildStudyPackage } from './study-package';
import { resolveMappingStatus, validateMapping } from './syllabus-mapping';

/**
 * Note orchestration.
 *
 * The rules live in `notes.ts`. This file puts a rule and a query together,
 * checks ownership, and keeps the source trail intact. It never generates a
 * fact: a deterministic draft copies extracted page text, and AI generation is
 * unavailable until a provider is configured.
 */

function fail<T>(code: ApiError['code'], message: string): ApiResult<T> {
  return { data: null, error: { code, message } };
}

interface ResolvedSource extends NoteSourceInput {
  excerpt: string | null;
}

/**
 * Resolve the source pages of a note against the real page text, so the excerpt
 * stays readable after the original file is deleted.
 */
async function resolveSources(
  client: SupabaseClient,
  documentId: string,
  sources: readonly NoteSourceInput[],
): Promise<ApiResult<ResolvedSource[]>> {
  if (sources.length === 0) return { data: [], error: null };
  const pages = await listPages(client, documentId);
  if (pages.error) return { data: null, error: pages.error };
  const byNumber = new Map((pages.data ?? []).map((page) => [page.pageNumber, page]));

  const resolved: ResolvedSource[] = [];
  for (const source of sources) {
    const page = byNumber.get(source.pageNumber);
    if (!page) {
      return fail(
        'invalid_input',
        `Page ${source.pageNumber} does not exist in this document. Process the document first.`,
      );
    }
    resolved.push({
      pageNumber: source.pageNumber,
      chapterId: source.chapterId,
      excerpt: source.excerpt ?? pageExcerpt(page.textContent, LIBRARY_LIMITS.excerptMaxLength),
    });
  }
  return { data: resolved, error: null };
}

async function assertDocumentOwned(
  client: SupabaseClient,
  userId: string,
  documentId: string | null,
): Promise<ApiResult<null>> {
  if (!documentId) return { data: null, error: null };
  const document = await getDocumentForUser(client, userId, documentId);
  if (document.error) return { data: null, error: document.error };
  if (!document.data) return fail('not_found', 'That document was not found.');
  return { data: null, error: null };
}

export async function createNote(
  client: SupabaseClient,
  userId: string,
  input: CreateNoteInput,
): Promise<ApiResult<StudyNote>> {
  const owned = await assertDocumentOwned(client, userId, input.documentId);
  if (owned.error) return { data: null, error: owned.error };

  const validation = validateNote({
    title: input.title,
    body: input.body,
    documentId: input.documentId,
    sourcePages: input.sourcePages,
  });
  if (!validation.ok) return fail('invalid_input', validation.message);

  if (input.chapterId) {
    const chapter = await getChapterForUser(client, userId, input.chapterId);
    if (chapter.error) return { data: null, error: chapter.error };
    if (!chapter.data) return fail('not_found', 'That chapter was not found.');
  }

  const sources = input.documentId
    ? await resolveSources(client, input.documentId, input.sourcePages)
    : { data: [] as ResolvedSource[], error: null };
  if (sources.error) return { data: null, error: sources.error };

  const inserted = await insertNote(client, {
    userId,
    documentId: input.documentId,
    chapterId: input.chapterId,
    sectionId: input.sectionId,
    kind: input.kind,
    title: input.title,
    body: input.body,
    language: input.language,
    status: input.generationSource === 'manual' ? 'draft' : 'generated',
    generationSource: input.generationSource,
    syllabusTopicId: input.syllabusTopicId,
  });
  if (inserted.error) return { data: null, error: inserted.error };

  if (input.documentId) {
    const saved = await replaceNoteSources(
      client,
      inserted.data.id,
      input.documentId,
      (sources.data ?? []).map((source) => ({
        pageNumber: source.pageNumber,
        chapterId: source.chapterId,
        excerpt: source.excerpt,
      })),
    );
    if (saved.error) return { data: null, error: saved.error };
  }

  return inserted;
}

export async function updateNote(
  client: SupabaseClient,
  userId: string,
  noteId: string,
  patch: UpdateNoteInput,
): Promise<ApiResult<StudyNote>> {
  const existing = await getNoteForUser(client, userId, noteId);
  if (existing.error) return { data: null, error: existing.error };
  const note = existing.data;
  if (!note) return fail('not_found', 'That note was not found.');
  if (!isNoteEditable(note.status)) {
    return fail(
      'conflict',
      'An approved note cannot be changed. Create a new revision instead.',
    );
  }

  const bodyChanged = patch.body !== undefined && patch.body !== note.body;
  const validation = validateNote({
    title: patch.title ?? note.title,
    body: patch.body ?? note.body,
    documentId: note.documentId,
    sourcePages: patch.sourcePages ?? [],
  });
  if (!validation.ok && patch.sourcePages === undefined) {
    // A title or body edit still needs a title and a bounded body.
    if (validation.message.includes('title') || validation.message.includes('too long')) {
      return fail('invalid_input', validation.message);
    }
  } else if (!validation.ok) {
    return fail('invalid_input', validation.message);
  }

  if (patch.sourcePages !== undefined && note.documentId) {
    const resolved = await resolveSources(client, note.documentId, patch.sourcePages);
    if (resolved.error) return { data: null, error: resolved.error };
    const saved = await replaceNoteSources(
      client,
      note.id,
      note.documentId,
      (resolved.data ?? []).map((source) => ({
        pageNumber: source.pageNumber,
        chapterId: source.chapterId,
        excerpt: source.excerpt,
      })),
    );
    if (saved.error) return { data: null, error: saved.error };
  }

  const nextStatus = statusAfterEdit(note.status, bodyChanged);

  return updateNoteRow(client, userId, noteId, {
    title: patch.title,
    body: patch.body,
    language: patch.language,
    kind: patch.kind,
    status: nextStatus === note.status ? undefined : nextStatus,
    syllabusTopicId: patch.syllabusTopicId,
    syllabusMappingStatus: patch.syllabusMappingStatus,
  });
}

export async function changeNoteStatus(
  client: SupabaseClient,
  userId: string,
  noteId: string,
  status: StudyNote['status'],
): Promise<ApiResult<StudyNote>> {
  const existing = await getNoteForUser(client, userId, noteId);
  if (existing.error) return { data: null, error: existing.error };
  const note = existing.data;
  if (!note) return fail('not_found', 'That note was not found.');

  if (!canTransitionNote(note.status, status)) {
    return fail('conflict', `A note in state "${note.status}" cannot become "${status}".`);
  }

  if (status === 'approved') {
    const sources = await listSourcesForNote(client, noteId);
    if (sources.error) return { data: null, error: sources.error };
    const validation = validateNoteForApproval(note, sources.data ?? []);
    if (!validation.ok) return fail('invalid_input', validation.message);
  }

  const now = new Date().toISOString();
  return updateNoteRow(client, userId, noteId, {
    status,
    approvedAt: status === 'approved' ? now : undefined,
    rejectedAt: status === 'rejected' ? now : undefined,
  });
}

export async function deleteNote(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<ApiResult<{ id: string }>> {
  return deleteNoteRow(client, userId, noteId);
}

/** A draft copy of an approved note. The original stays untouched. */
export async function createNoteRevision(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<ApiResult<StudyNote>> {
  const existing = await getNoteForUser(client, userId, noteId);
  if (existing.error) return { data: null, error: existing.error };
  const note = existing.data;
  if (!note) return fail('not_found', 'That note was not found.');
  if (note.status !== 'approved') {
    return fail('conflict', 'Only an approved note needs a new revision. Edit this note instead.');
  }

  const draft = buildNoteRevision(note);
  const inserted = await insertNote(client, {
    userId: draft.userId,
    documentId: draft.documentId,
    chapterId: draft.chapterId,
    sectionId: draft.sectionId,
    kind: draft.kind,
    title: draft.title,
    body: draft.body,
    language: draft.language,
    status: draft.status,
    generationSource: draft.generationSource,
    revisionOfNoteId: draft.revisionOfNoteId,
    syllabusTopicId: draft.syllabusTopicId,
    syllabusMappingStatus: draft.syllabusMappingStatus,
  });
  if (inserted.error) return { data: null, error: inserted.error };

  const sources = await listSourcesForNote(client, noteId);
  if (sources.error) return { data: null, error: sources.error };
  if ((sources.data ?? []).length > 0) {
    const saved = await replaceNoteSources(
      client,
      inserted.data.id,
      note.documentId,
      (sources.data ?? []).map((source) => ({
        pageNumber: source.pageNumber ?? 1,
        chapterId: source.chapterId,
        excerpt: source.excerpt,
      })),
    );
    if (saved.error) return { data: null, error: saved.error };
  }

  return inserted;
}

export interface NoteBundle {
  note: StudyNote;
  sources: NoteSource[];
  documentTitle: string | null;
  documentId: string | null;
  chapterTitle: string | null;
  pageVerificationPossible: boolean;
  revisionOfTitle: string | null;
}

export async function loadNoteBundle(
  client: SupabaseClient,
  userId: string,
  noteId: string,
): Promise<ApiResult<NoteBundle>> {
  const existing = await getNoteForUser(client, userId, noteId);
  if (existing.error) return { data: null, error: existing.error };
  const note = existing.data;
  if (!note) return fail('not_found', 'That note was not found.');

  const sources = await listSourcesForNote(client, noteId);
  if (sources.error) return { data: null, error: sources.error };

  let documentTitle: string | null = null;
  let pageVerificationPossible = false;
  if (note.documentId) {
    const document = await getDocumentForUser(client, userId, note.documentId);
    if (document.error) return { data: null, error: document.error };
    documentTitle = document.data?.title ?? null;
    pageVerificationPossible = document.data?.originalDeletedAt === null;
  }

  let chapterTitle: string | null = null;
  if (note.chapterId) {
    const chapter = await getChapterForUser(client, userId, note.chapterId);
    if (chapter.error) return { data: null, error: chapter.error };
    chapterTitle = chapter.data?.title ?? null;
  }

  let revisionOfTitle: string | null = null;
  if (note.revisionOfNoteId) {
    const original = await getNoteForUser(client, userId, note.revisionOfNoteId);
    if (original.error) return { data: null, error: original.error };
    revisionOfTitle = original.data?.title ?? null;
  }

  return {
    data: {
      note,
      sources: sources.data ?? [],
      documentTitle,
      documentId: note.documentId,
      chapterTitle,
      pageVerificationPossible,
      revisionOfTitle,
    },
    error: null,
  };
}

/**
 * Deterministic chapter-notes draft: the extracted text of the chapter pages,
 * each page marked with its number. Nothing is summarised and nothing is added.
 */
export async function createChapterNotesDraft(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
): Promise<ApiResult<StudyNote>> {
  const chapter = await getChapterForUser(client, userId, chapterId);
  if (chapter.error) return { data: null, error: chapter.error };
  const found = chapter.data;
  if (!found) return fail('not_found', 'That chapter was not found.');

  const pages = await listPages(client, found.documentId);
  if (pages.error) return { data: null, error: pages.error };
  const inRange = (pages.data ?? []).filter(
    (page) =>
      page.pageNumber >= found.pageStart &&
      page.pageNumber <= found.pageEnd &&
      page.status === 'extracted' &&
      page.textContent.trim().length > 0,
  );

  const body = buildExtractedNotesDraft(
    inRange.map((page) => ({ pageNumber: page.pageNumber, text: page.textContent })),
  );
  if (body.trim().length === 0) {
    return fail(
      'conflict',
      'This chapter has no extracted text yet. Process the pages first, or write the note by hand.',
    );
  }

  const inserted = await insertNote(client, {
    userId,
    documentId: found.documentId,
    chapterId: found.id,
    sectionId: null,
    kind: 'chapter_notes',
    title: found.title,
    body,
    language: 'ne',
    status: 'generated',
    generationSource: 'deterministic',
  });
  if (inserted.error) return { data: null, error: inserted.error };

  const sources = await replaceNoteSources(
    client,
    inserted.data.id,
    found.documentId,
    inRange.slice(0, 200).map((page) => ({
      pageNumber: page.pageNumber,
      chapterId: found.id,
      excerpt: pageExcerpt(page.textContent, LIBRARY_LIMITS.excerptMaxLength),
    })),
  );
  if (sources.error) return { data: null, error: sources.error };

  return inserted;
}

// ---- Optional syllabus mapping -------------------------------------------

async function mapItem(
  requested: { syllabusTopicId?: string | null; syllabusMappingStatus?: MappingStatus },
  current: MappingStatus,
): Promise<ApiResult<MappingStatus>> {
  // Check what was asked for, not the resolved value: asking for a confirmed
  // mapping with no topic is an error, not a silent downgrade.
  if (requested.syllabusMappingStatus !== undefined) {
    const validation = validateMapping({
      syllabusTopicId: requested.syllabusTopicId ?? null,
      syllabusMappingStatus: requested.syllabusMappingStatus,
    });
    if (!validation.ok) return fail('invalid_input', validation.message);
  }

  const status = resolveMappingStatus(requested, current);
  const resolved = validateMapping({
    syllabusTopicId: status === 'unmapped' ? null : (requested.syllabusTopicId ?? null),
    syllabusMappingStatus: status,
  });
  if (!resolved.ok) return fail('invalid_input', resolved.message);
  return { data: status, error: null };
}

export async function mapDocumentToSyllabus(
  client: SupabaseClient,
  userId: string,
  documentId: string,
  requested: { syllabusTopicId: string | null; syllabusMappingStatus?: MappingStatus },
): Promise<ApiResult<{ id: string; syllabusMappingStatus: MappingStatus }>> {
  const document = await getDocumentForUser(client, userId, documentId);
  if (document.error) return { data: null, error: document.error };
  if (!document.data) return fail('not_found', 'That document was not found.');

  const status = await mapItem(requested, document.data.syllabusMappingStatus);
  if (status.error) return { data: null, error: status.error };

  const updated = await updateDocumentRow(client, userId, documentId, {
    syllabusTopicId: requested.syllabusTopicId,
    syllabusMappingStatus: status.data!,
  });
  if (updated.error) return { data: null, error: updated.error };
  return { data: { id: documentId, syllabusMappingStatus: status.data! }, error: null };
}

export async function mapChapterToSyllabus(
  client: SupabaseClient,
  userId: string,
  chapterId: string,
  requested: { syllabusTopicId: string | null; syllabusMappingStatus?: MappingStatus },
): Promise<ApiResult<{ id: string; syllabusMappingStatus: MappingStatus }>> {
  const chapter = await getChapterForUser(client, userId, chapterId);
  if (chapter.error) return { data: null, error: chapter.error };
  if (!chapter.data) return fail('not_found', 'That chapter was not found.');

  const status = await mapItem(requested, chapter.data.syllabusMappingStatus);
  if (status.error) return { data: null, error: status.error };

  const updated = await updateChapterRow(client, userId, chapterId, {
    syllabusTopicId: requested.syllabusTopicId,
    syllabusMappingStatus: status.data!,
  });
  if (updated.error) return { data: null, error: updated.error };
  return { data: { id: chapterId, syllabusMappingStatus: status.data! }, error: null };
}

export async function mapNoteToSyllabus(
  client: SupabaseClient,
  userId: string,
  noteId: string,
  requested: { syllabusTopicId: string | null; syllabusMappingStatus?: MappingStatus },
): Promise<ApiResult<{ id: string; syllabusMappingStatus: MappingStatus }>> {
  const note = await getNoteForUser(client, userId, noteId);
  if (note.error) return { data: null, error: note.error };
  if (!note.data) return fail('not_found', 'That note was not found.');

  const status = await mapItem(requested, note.data.syllabusMappingStatus);
  if (status.error) return { data: null, error: status.error };

  const updated = await updateNoteRow(client, userId, noteId, {
    syllabusTopicId: requested.syllabusTopicId,
    syllabusMappingStatus: status.data!,
  });
  if (updated.error) return { data: null, error: updated.error };
  return { data: { id: noteId, syllabusMappingStatus: status.data! }, error: null };
}

// ---- Study package --------------------------------------------------------

export async function studyPackageForDocument(
  client: SupabaseClient,
  userId: string,
  documentId: string,
): Promise<ApiResult<StudyPackage[]>> {
  const document = await getDocumentForUser(client, userId, documentId);
  if (document.error) return { data: null, error: document.error };
  if (!document.data) return fail('not_found', 'That document was not found.');

  const [chapters, notes] = await Promise.all([
    listChapters(client, documentId),
    listNotesForUser(client, userId, { documentId }),
  ]);
  if (chapters.error) return { data: null, error: chapters.error };
  if (notes.error) return { data: null, error: notes.error };

  const chapterRows = chapters.data ?? [];
  const noteRows = notes.data ?? [];
  const packages: StudyPackage[] = chapterRows.map((chapter: DocumentChapter) =>
    buildStudyPackage(documentId, chapter, noteRows),
  );

  const unassigned = noteRows.filter(
    (note) => !note.chapterId || !chapterRows.some((chapter) => chapter.id === note.chapterId),
  );
  if (unassigned.length > 0) {
    packages.push(buildStudyPackage(documentId, null, unassigned));
  }

  return { data: packages, error: null };
}

// ---- Auto-save extracted text ---------------------------------------------

export interface SaveExtractedTextToNoteInput {
  client: SupabaseClient;
  userId: string;
  documentId: string;
  topic: string | null;
  documentTitle: string;
  pages: readonly { pageNumber: number; text: string }[];
}

/**
 * Save extracted page text into a note with the chosen topic. A matching topic
 * note is reused and the new text is appended, so one topic keeps one note.
 * The text is marked as unverified because it came from OCR or extraction.
 */
export async function saveExtractedTextToNote(
  input: SaveExtractedTextToNoteInput,
): Promise<ApiResult<StudyNote>> {
  const title = (input.topic?.trim() || input.documentTitle || 'Uploaded notes')
    .trim()
    .slice(0, LIBRARY_LIMITS.noteTitleMaxLength);
  const extracted = input.pages
    .filter((page) => page.text.trim().length > 0)
    .map((page) => `[Page ${page.pageNumber}]\n${page.text.trim()}`)
    .join('\n\n');
  if (extracted.trim().length === 0) {
    return fail('conflict', 'There is no extracted text to save into notes.');
  }

  const marked = `AI-extracted text (needs review)\n\n${extracted}`.slice(0, LIBRARY_LIMITS.noteBodyMaxLength);

  const existingNotes = await listNotesForUser(input.client, input.userId);
  if (existingNotes.error) return { data: null, error: existingNotes.error };

  const existing = (existingNotes.data ?? []).find(
    (note) => note.title.trim().toLowerCase() === title.toLowerCase(),
  );

  if (existing) {
    const separator = `\n\n--- Added from ${input.documentTitle} on ${new Date().toISOString().slice(0, 10)} ---\n`;
    const body = `${existing.body}${separator}${marked}`.slice(0, LIBRARY_LIMITS.noteBodyMaxLength);

    const previousSources = await listSourcesForNote(input.client, existing.id);
    if (previousSources.error) return { data: null, error: previousSources.error };
    const pageNumbers = new Set((previousSources.data ?? []).map((source) => source.pageNumber));
    const combinedSources = [
      ...(previousSources.data ?? []).map((source) => ({
        pageNumber: source.pageNumber ?? 1,
        chapterId: source.chapterId,
        excerpt: source.excerpt,
      })),
      ...input.pages
        .filter((page) => !pageNumbers.has(page.pageNumber))
        .map((page) => ({
          pageNumber: page.pageNumber,
          chapterId: null,
          excerpt: page.text.trim().slice(0, LIBRARY_LIMITS.excerptMaxLength),
        })),
    ];

    const updated = await updateNoteRow(input.client, input.userId, existing.id, { body });
    if (updated.error) return { data: null, error: updated.error };
    await replaceNoteSources(input.client, existing.id, input.documentId, combinedSources);
    return updated;
  }

  const inserted = await insertNote(input.client, {
    userId: input.userId,
    documentId: input.documentId,
    chapterId: null,
    sectionId: null,
    kind: 'freeform',
    title,
    body: marked,
    language: 'ne',
    status: 'needs_review',
    generationSource: 'ai_pending',
  });
  if (inserted.error) return { data: null, error: inserted.error };

  await replaceNoteSources(
    input.client,
    inserted.data.id,
    input.documentId,
    input.pages.map((page) => ({
      pageNumber: page.pageNumber,
      chapterId: null,
      excerpt: page.text.trim().slice(0, LIBRARY_LIMITS.excerptMaxLength),
    })),
  );

  return inserted;
}

// ---- AI note generation ---------------------------------------------------

/**
 * Generate an improved study note from a note's source text using the owner's
 * saved AI provider. The result is marked as AI output that still needs review.
 * The original source text is kept in the note body.
 */
export async function generateAiNote(...args: any[]): Promise<ApiResult<StudyNote>> {
  let client: SupabaseClient;
  let userId: string;
  let noteId: string;
  let deps: { router?: AiRouter } = {};
  const first = args[0];
  if (first && typeof first === 'object' && 'client' in first) {
    client = first.client;
    userId = first.userId;
    noteId = first.noteId;
    deps = first;
  } else {
    [client, userId, noteId, deps = {}] = args;
  }

  const existing = await getNoteForUser(client, userId, noteId);
  if (existing.error) return { data: null, error: existing.error };
  const note = existing.data;
  if (!note) return fail('not_found', 'That note was not found.');

  if (note.status === 'approved') {
    return fail('conflict', 'An approved note cannot be replaced. Create a new revision first.');
  }

  let sourceText = '';
  if (note.documentId) {
    const pagesResult = await listPages(client, note.documentId);
    if (pagesResult.error) return { data: null, error: pagesResult.error };
    const sourcesResult = await listSourcesForNote(client, note.id);
    if (sourcesResult.error) return { data: null, error: sourcesResult.error };
    const sourcePages = new Set(
      (sourcesResult.data ?? [])
        .map((source) => source.pageNumber)
        .filter((pageNumber): pageNumber is number => pageNumber !== null),
    );
    const rows =
      sourcePages.size === 0
        ? (pagesResult.data ?? [])
        : (pagesResult.data ?? []).filter((page) => sourcePages.has(page.pageNumber));
    sourceText = rows
      .map((page) => `[Page ${page.pageNumber}]\n${page.textContent.trim()}`)
      .join('\n\n');
  }

  if (!sourceText.trim()) sourceText = note.body.trim();
  if (!sourceText.trim()) {
    return fail('invalid_input', 'This note has no source text to improve.');
  }

  sourceText = sourceText.slice(0, 12000);

  const router = deps.router ?? (await createOwnerAwareAiRouter({ supabase: client, userId }));
  if (!router.config.enabled || router.providers.length === 0) {
    return fail(
      'provider_not_configured',
      'AI note generation needs a configured AI provider. Save an AI provider key in Settings first.',
    );
  }

  const messages = [
    {
      role: 'system' as const,
      content:
        'You improve study notes from source text. Keep every fact from the source. ' +
        'Fix OCR spelling and grammar, especially Nepali spelling. Do not invent facts. ' +
        'Write in the same language as the source. Use clear, short bullet points under a "Key points" heading. ' +
        'For each key point, add short sub-bullets that explain it in simple words. ' +
        'If the source contains an old or outdated fact (date, number, name, or event), add the latest known version next to it as "Old value / now: new value". ' +
        'If you are not sure of the latest version, write "check latest" instead of guessing. ' +
        'Mark every such update as an AI update that needs review.',
    },
    {
      role: 'user' as const,
      content: `Source text:\n${sourceText}\n\nWrite the improved study note now.`,
    },
  ];

  const generated = await router.generate({
    userId,
    messages,
    maxOutputTokens: Math.min(router.config.maxOutputTokens, 2000),
    temperature: 0.2,
  });
  if (generated.error || !generated.data) {
    return fail(
      (generated.error?.code as any) ?? 'provider_unavailable',
      generated.error?.message ?? 'The AI provider could not generate this note.',
    );
  }

  const aiText = generated.data.text.trim();
  const body = `AI-generated note (needs review)\n\n${aiText}\n\nSource text (OCR)\n${sourceText}`.slice(
    0,
    LIBRARY_LIMITS.noteBodyMaxLength,
  );

  const nextStatus = note.status === 'rejected' ? 'draft' : 'needs_review';
  const updated = await updateNoteRow(client, userId, noteId, {
    body,
    status: nextStatus,
    generationSource: 'ai_pending',
    generationProvider: generated.data.provider,
    aiModel: generated.data.model,
  });
  if (updated.error) return { data: null, error: updated.error };
  return updated;
}

export async function editNoteWithChat(input: {
  client: SupabaseClient;
  userId: string;
  noteId: string;
  instruction: string;
  router?: AiRouter;
}): Promise<ApiResult<{ note: StudyNote; reply: string; previousBody: string }>> {
  const instruction = input.instruction.trim();
  if (instruction.length === 0) {
    return fail('invalid_input', 'Write an instruction for the note.');
  }
  if (instruction.length > 2000) {
    return fail('invalid_input', 'The instruction is too long. Keep it under 2000 characters.');
  }

  const existing = await getNoteForUser(input.client, input.userId, input.noteId);
  if (existing.error) return { data: null, error: existing.error };
  const note = existing.data;
  if (!note) return fail('not_found', 'That note was not found.');
  if (note.status === 'approved') {
    return fail('conflict', 'An approved note cannot be changed. Create a new revision first.');
  }

  const protectedMarkers = ['\n\nSource text (OCR)\n'];
  let idx = -1;
  for (const marker of protectedMarkers) {
    const found = note.body.indexOf(marker);
    if (found !== -1 && (idx === -1 || found < idx)) idx = found;
  }
  const editableRaw = idx === -1 ? note.body : note.body.slice(0, idx);
  const protectedSuffix = idx === -1 ? '' : note.body.slice(idx);

  const cleanedEditable = editableRaw
    .replace(/^AI-(?:generated|extracted|edited) note \(needs review\)\n\n/i, '')
    .trim();

  if (cleanedEditable.length === 0 && protectedSuffix.length === 0) {
    return fail('invalid_input', 'This note has no text to edit.');
  }

  const sourceForAi = cleanedEditable.length > 0 ? cleanedEditable : note.body.trim();

  const router =
    input.router ?? (await createOwnerAwareAiRouter({ supabase: input.client, userId: input.userId }));
  if (!router.config.enabled || router.providers.length === 0) {
    return fail(
      'provider_not_configured',
      'Note chat needs a configured AI provider. Save an AI provider key in Settings first.',
    );
  }

  const messages = [
    {
      role: 'system' as const,
      content:
        'You edit a study note according to the user\'s instruction. Apply exactly what the user asks and nothing else. ' +
        'Keep the same language as the note. Keep facts; do not invent facts. Keep bullet points if they exist. ' +
        'Return JSON only with two keys: "summary" (one short sentence saying what you changed) and "content" ' +
        '(the full updated note content). Do not include the protected source section; it is added separately.',
    },
    {
      role: 'user' as const,
      content: `Current note content:\n${sourceForAi}\n\nInstruction: ${instruction}\n\nReturn JSON only.`,
    },
  ];

  const generated = await router.generate({
    userId: input.userId,
    messages,
    maxOutputTokens: Math.min(router.config.maxOutputTokens, 2000),
    temperature: 0.2,
  });
  if (generated.error || !generated.data) {
    return fail(
      (generated.error?.code as any) ?? 'provider_unavailable',
      generated.error?.message ?? 'The AI provider could not edit this note.',
    );
  }

  let summary = 'Updated the note as you asked.';
  let newContent = generated.data.text.trim();
  try {
    const match = newContent.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]) as { summary?: unknown; content?: unknown };
      if (typeof parsed.content === 'string' && parsed.content.trim().length > 0) {
        newContent = parsed.content.trim();
      }
      if (typeof parsed.summary === 'string' && parsed.summary.trim().length > 0) {
        summary = parsed.summary.trim();
      }
    }
  } catch {
    // Keep the raw text as content and the default summary.
  }

  const marking = 'AI-edited note (needs review)';
  const newBody = `${marking}\n\n${newContent}${protectedSuffix}`.slice(0, LIBRARY_LIMITS.noteBodyMaxLength);

  const nextStatus = note.status === 'rejected' ? 'draft' : 'needs_review';
  const updated = await updateNoteRow(input.client, input.userId, input.noteId, {
    body: newBody,
    status: nextStatus,
    generationSource: 'ai_pending',
    generationProvider: generated.data.provider,
    aiModel: generated.data.model,
  });
  if (updated.error) return { data: null, error: updated.error };

  return {
    data: { note: updated.data!, reply: summary, previousBody: note.body },
    error: null,
  };
}

export const chatEditNote = editNoteWithChat;
