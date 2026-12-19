/**
 * Document-library domain types. No framework imports.
 *
 * A document is one uploaded file. Its pages, chapters, sections and notes all
 * point back to it, so every study item keeps a source reference. `null` means
 * "not known yet" and is never a guessed value.
 */

import type {
  CHAPTER_ORIGINS,
  CHAPTER_STATUSES,
  DOCUMENT_FORMATS,
  DOCUMENT_STATUSES,
  EXTRACTION_METHODS,
  GENERATION_SOURCES,
  MAPPING_STATUSES,
  NOTE_KINDS,
  NOTE_LANGUAGES,
  NOTE_STATUSES,
  PAGE_STATUSES,
  SECTION_STATUSES,
} from '../constants/library';

export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export type PageStatus = (typeof PAGE_STATUSES)[number];
export type SectionStatus = (typeof SECTION_STATUSES)[number];
export type ExtractionMethod = (typeof EXTRACTION_METHODS)[number];
export type ChapterOrigin = (typeof CHAPTER_ORIGINS)[number];
export type ChapterStatus = (typeof CHAPTER_STATUSES)[number];
export type MappingStatus = (typeof MAPPING_STATUSES)[number];
export type NoteStatus = (typeof NOTE_STATUSES)[number];
export type NoteKind = (typeof NOTE_KINDS)[number];
export type NoteLanguage = (typeof NOTE_LANGUAGES)[number];
export type GenerationSource = (typeof GENERATION_SOURCES)[number];

export interface Document {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  originalFilename: string;
  /** `null` after the original file is deleted. Extracted text stays. */
  storagePath: string | null;
  mimeType: string;
  sourceFormat: DocumentFormat;
  fileSizeBytes: number;
  pageCount: number | null;
  status: DocumentStatus;
  progressPercent: number;
  pagesProcessed: number;
  pagesTotal: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  processingStartedAt: string | null;
  processingFinishedAt: string | null;
  originalDeletedAt: string | null;
  syllabusTopicId: string | null;
  syllabusMappingStatus: MappingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentPage {
  id: string;
  documentId: string;
  pageNumber: number;
  textContent: string;
  charCount: number;
  extractionMethod: ExtractionMethod;
  confidence: number | null;
  needsReview: boolean;
  status: PageStatus;
  errorCode: string | null;
  errorMessage: string | null;
  sectionIndex: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessingSection {
  id: string;
  documentId: string;
  sectionIndex: number;
  pageStart: number;
  pageEnd: number;
  status: SectionStatus;
  attempts: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface DocumentChapter {
  id: string;
  documentId: string;
  userId: string;
  title: string;
  position: number;
  pageStart: number;
  pageEnd: number;
  origin: ChapterOrigin;
  status: ChapterStatus;
  syllabusTopicId: string | null;
  syllabusMappingStatus: MappingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentSection {
  id: string;
  chapterId: string;
  documentId: string;
  title: string;
  position: number;
  pageStart: number;
  pageEnd: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyNote {
  id: string;
  userId: string;
  documentId: string | null;
  chapterId: string | null;
  sectionId: string | null;
  kind: NoteKind;
  title: string;
  body: string;
  language: NoteLanguage;
  status: NoteStatus;
  generationSource: GenerationSource;
  generationProvider: string | null;
  aiModel: string | null;
  revisionOfNoteId: string | null;
  syllabusTopicId: string | null;
  syllabusMappingStatus: MappingStatus;
  approvedAt: string | null;
  rejectedAt: string | null;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One page (or chapter-level) reference behind a note. */
export interface NoteSource {
  id: string;
  noteId: string;
  documentId: string | null;
  pageNumber: number | null;
  chapterId: string | null;
  excerpt: string | null;
  createdAt: string;
}

export interface StudyNoteWithSources {
  note: StudyNote;
  sources: NoteSource[];
}

export interface StorageUsage {
  originalFileCount: number;
  originalBytes: number;
  quotaBytes: number;
}

/** A reusable structure for one part of a study package. */
export interface StudyPackageItem {
  kind: NoteKind;
  label: string;
  noteId: string | null;
  status: 'missing' | NoteStatus;
  generationMode: 'deterministic' | 'ai_required' | 'manual';
}

export interface StudyPackage {
  documentId: string;
  chapterId: string | null;
  chapterTitle: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  items: StudyPackageItem[];
}
