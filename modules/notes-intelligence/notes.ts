import { LIBRARY_LIMITS } from '../../shared/constants/library';
import type { MappingStatus, NoteKind, NoteSource, NoteStatus, StudyNote } from '../../shared/types/library';

/**
 * Note rules.
 *
 * A note is editable while it is a draft, generated or under review. An approved
 * note is frozen: a change creates a new revision row, so approved content is
 * never replaced silently. Generation never marks content as verified.
 */

/** Allowed status changes. Every other change is a conflict. */
export const NOTE_TRANSITIONS: Record<NoteStatus, readonly NoteStatus[]> = {
  draft: ['needs_review', 'generated'],
  generated: ['needs_review', 'draft'],
  needs_review: ['approved', 'rejected', 'draft'],
  approved: ['rejected'],
  rejected: ['draft'],
};

export function canTransitionNote(from: NoteStatus, to: NoteStatus): boolean {
  return NOTE_TRANSITIONS[from].includes(to);
}

/** An approved note is read-only. Rejected and draft notes are editable again. */
export function isNoteEditable(status: NoteStatus): boolean {
  return status !== 'approved';
}

/** Kinds the deterministic path can build without an AI provider. */
export const DETERMINISTIC_NOTE_KINDS: readonly NoteKind[] = ['chapter_notes', 'freeform'];

export function requiresAiProvider(kind: NoteKind): boolean {
  return !DETERMINISTIC_NOTE_KINDS.includes(kind);
}

export interface NoteDraftInput {
  title: string;
  body: string;
  documentId: string | null;
  sourcePages: readonly { pageNumber: number }[];
}

export type NoteValidation = { ok: true } | { ok: false; message: string };

/** Rules checked before a note is saved. */
export function validateNote(input: NoteDraftInput): NoteValidation {
  const title = input.title.trim();
  if (title.length === 0) return { ok: false, message: 'A note needs a title.' };
  if (title.length > LIBRARY_LIMITS.noteTitleMaxLength) {
    return { ok: false, message: `The title is longer than ${LIBRARY_LIMITS.noteTitleMaxLength} characters.` };
  }
  if (input.body.length > LIBRARY_LIMITS.noteBodyMaxLength) {
    return { ok: false, message: 'The note body is too long.' };
  }
  if (input.documentId && input.sourcePages.length === 0) {
    return {
      ok: false,
      message: 'A note about a document needs at least one source page reference.',
    };
  }
  if (new Set(input.sourcePages.map((page) => page.pageNumber)).size !== input.sourcePages.length) {
    return { ok: false, message: 'Two source references use the same page.' };
  }
  return { ok: true };
}

/**
 * An approval needs content and a source trail. A note with no source cannot be
 * approved, because the user could not check it against the original material.
 */
export function validateNoteForApproval(
  note: Pick<StudyNote, 'body' | 'documentId'>,
  sources: readonly Pick<NoteSource, 'pageNumber'>[],
): NoteValidation {
  if (note.body.trim().length === 0) {
    return { ok: false, message: 'An empty note cannot be approved.' };
  }
  if (note.documentId && sources.length === 0) {
    return { ok: false, message: 'Add at least one source page before approving this note.' };
  }
  return { ok: true };
}

/** The next status after an edit, so edited generated text is reviewed again. */
export function statusAfterEdit(current: NoteStatus, bodyChanged: boolean): NoteStatus {
  if (!bodyChanged) return current;
  if (current === 'approved') return current; // Blocked before this point.
  if (current === 'generated') return 'needs_review';
  return current;
}

/**
 * A new revision of an approved note: a draft copy that keeps the source trail
 * and points at the note it replaces.
 */
export function buildNoteRevision(
  note: StudyNote,
  overrides: Partial<Pick<StudyNote, 'title' | 'body'>> = {},
): Pick<
  StudyNote,
  | 'userId'
  | 'documentId'
  | 'chapterId'
  | 'sectionId'
  | 'kind'
  | 'title'
  | 'body'
  | 'language'
  | 'status'
  | 'generationSource'
  | 'revisionOfNoteId'
  | 'syllabusTopicId'
  | 'syllabusMappingStatus'
> {
  return {
    userId: note.userId,
    documentId: note.documentId,
    chapterId: note.chapterId,
    sectionId: note.sectionId,
    kind: note.kind,
    title: overrides.title ?? note.title,
    body: overrides.body ?? note.body,
    language: note.language,
    status: 'draft',
    generationSource: note.generationSource,
    revisionOfNoteId: note.id,
    syllabusTopicId: note.syllabusTopicId,
    syllabusMappingStatus: note.syllabusMappingStatus,
  };
}

/**
 * Body of a deterministic chapter-notes draft: the extracted page text with a
 * page marker before each page. It copies source text and invents nothing.
 */
export function buildExtractedNotesDraft(
  pages: readonly { pageNumber: number; text: string }[],
): string {
  return pages
    .filter((page) => page.text.trim().length > 0)
    .map((page) => `[पृष्ठ ${page.pageNumber}]\n${page.text.trim()}`)
    .join('\n\n');
}

export function mappedLabel(status: MappingStatus): string {
  switch (status) {
    case 'confirmed':
      return 'Mapped to a syllabus topic (confirmed).';
    case 'suggested':
      return 'Mapping suggested, not confirmed.';
    default:
      return 'Not mapped to a syllabus topic. Mapping is optional.';
  }
}
