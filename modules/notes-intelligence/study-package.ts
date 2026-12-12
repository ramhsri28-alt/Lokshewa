import {
  NOTE_KINDS,
  NOTE_KIND_LABELS,
} from '../../shared/constants/library';
import type {
  DocumentChapter,
  NoteKind,
  NoteStatus,
  StudyNote,
  StudyPackage,
  StudyPackageItem,
} from '../../shared/types/library';
import { requiresAiProvider } from './notes';

/**
 * Study package outline.
 *
 * Each chapter can hold the seven parts of a complete study package. This file
 * describes the structure and reads the notes that exist. It does not fill a
 * part that has no content, and it never presents generated text as verified.
 */

export const STUDY_PACKAGE_KINDS: readonly NoteKind[] = [
  'chapter_notes',
  'revision_summary',
  'important_facts',
  'flashcards',
  'mnemonics',
  'mcq_drafts',
  'predicted_questions',
];

export function packageItemFor(
  kind: NoteKind,
  notes: readonly StudyNote[],
): StudyPackageItem {
  const matching = notes.filter((note) => note.kind === kind);
  const preferred =
    matching.find((note) => note.status === 'approved') ??
    matching.find((note) => note.status === 'needs_review') ??
    matching.find((note) => note.status === 'generated') ??
    matching.find((note) => note.status === 'draft') ??
    null;

  return {
    kind,
    label: NOTE_KIND_LABELS[kind],
    noteId: preferred?.id ?? null,
    status: preferred?.status ?? 'missing',
    generationMode: requiresAiProvider(kind) ? 'ai_required' : 'deterministic',
  };
}

/** Outline of one chapter's package from the notes that exist. */
export function buildStudyPackage(
  documentId: string,
  chapter: Pick<DocumentChapter, 'id' | 'title' | 'pageStart' | 'pageEnd'> | null,
  notes: readonly StudyNote[],
): StudyPackage {
  const chapterNotes = chapter ? notes.filter((note) => note.chapterId === chapter.id) : notes;
  return {
    documentId,
    chapterId: chapter?.id ?? null,
    chapterTitle: chapter?.title ?? null,
    pageStart: chapter?.pageStart ?? null,
    pageEnd: chapter?.pageEnd ?? null,
    items: STUDY_PACKAGE_KINDS.map((kind) => packageItemFor(kind, chapterNotes)),
  };
}

/** True when a package part exists and is approved. */
export function isPackageItemApproved(item: StudyPackageItem): boolean {
  return item.status === 'approved';
}

/** A short, honest statement about what the package can produce today. */
export function packageStatusMessage(notes: readonly StudyNote[]): string {
  if (notes.length === 0) {
    return 'No study material exists for this chapter yet. Create a chapter-notes draft from the extracted text, or write a note.';
  }
  const approved = notes.filter((note) => note.status === 'approved').length;
  const review = notes.filter((note) => note.status === 'needs_review').length;
  const generated = notes.filter((note) => note.status === 'generated').length;
  return `${notes.length} note(s): ${approved} approved, ${review} need review, ${generated} generated and not yet reviewed.`;
}

export interface GenerationAvailability {
  deterministic: readonly NoteKind[];
  aiRequired: readonly NoteKind[];
  aiConfigured: boolean;
  message: string;
}

/**
 * What generation can do right now. AI generation stays unavailable until a
 * provider key is configured; the app must not fake it.
 */
export function generationAvailability(aiConfigured: boolean): GenerationAvailability {
  const deterministic = NOTE_KINDS.filter((kind) => !requiresAiProvider(kind));
  const aiRequired = NOTE_KINDS.filter((kind) => requiresAiProvider(kind));
  return {
    deterministic,
    aiRequired,
    aiConfigured,
    message: aiConfigured
      ? 'An AI provider is configured. Generated material still needs review and approval.'
      : 'AI generation is not configured. Notes can be written or created from extracted text and edited by hand. No AI output is produced or simulated.',
  };
}

export function countByStatus(notes: readonly StudyNote[]): Record<NoteStatus | 'missing', number> {
  const counts: Record<NoteStatus | 'missing', number> = {
    missing: 0,
    draft: 0,
    generated: 0,
    needs_review: 0,
    approved: 0,
    rejected: 0,
  };
  for (const note of notes) counts[note.status] += 1;
  return counts;
}
