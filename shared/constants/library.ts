/**
 * Fixed document-library values and safety bounds.
 * No dependencies. These are limits and states, never study content.
 */

export const DOCUMENT_STATUSES = [
  'uploaded',
  'queued',
  'processing',
  'partially_processed',
  'completed',
  'failed',
  'deletion_pending',
  'deleted',
] as const;

export const PAGE_STATUSES = ['pending', 'extracted', 'failed', 'skipped'] as const;

export const SECTION_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const;

export const EXTRACTION_METHODS = ['none', 'text_layer', 'ocr', 'manual'] as const;

export const DOCUMENT_FORMATS = ['pdf', 'png', 'jpg', 'txt'] as const;

export const CHAPTER_ORIGINS = ['detected', 'manual'] as const;

export const CHAPTER_STATUSES = ['suggested', 'confirmed'] as const;

export const MAPPING_STATUSES = ['unmapped', 'suggested', 'confirmed'] as const;

export const NOTE_STATUSES = ['draft', 'generated', 'needs_review', 'approved', 'rejected'] as const;

/**
 * One kind per part of the study package. `chapter_notes` is the only kind the
 * deterministic path can produce today; the rest need a configured AI provider.
 */
export const NOTE_KINDS = [
  'chapter_notes',
  'revision_summary',
  'important_facts',
  'flashcards',
  'mnemonics',
  'mcq_drafts',
  'predicted_questions',
  'freeform',
] as const;

export const GENERATION_SOURCES = ['manual', 'deterministic', 'ai_pending'] as const;

export const NOTE_LANGUAGES = ['ne', 'en'] as const;

/** The private storage bucket. Original files are never public. */
export const DOCUMENT_BUCKET = 'documents';

export const LIBRARY_LIMITS = {
  /** 20 MB per file. Well under the Supabase free-tier per-object ceiling. */
  fileSizeMaxBytes: 20 * 1024 * 1024,
  /** 500 MB of original files per user, inside the 1 GB free-tier bucket. */
  storageQuotaBytes: 500 * 1024 * 1024,
  /** A signed file link is valid for two minutes. */
  signedUrlTtlSeconds: 120,
  /** Pages processed per section. Small enough for a free-tier request. */
  sectionPageCount: 10,
  pageCountMax: 5000,
  titleMaxLength: 200,
  descriptionMaxLength: 2000,
  chapterTitleMaxLength: 200,
  noteTitleMaxLength: 200,
  noteBodyMaxLength: 100000,
  /** OCR below this confidence always needs a human review. */
  ocrConfidenceReviewThreshold: 0.8,
  /** Keep stored page text bounded so one page cannot fill the database. */
  pageTextMaxLength: 200000,
  excerptMaxLength: 500,
} as const;

export const SOURCE_FORMAT_LABELS: Record<(typeof DOCUMENT_FORMATS)[number], string> = {
  pdf: 'PDF',
  png: 'PNG image',
  jpg: 'JPEG image',
  txt: 'Plain text',
};

export const DOCUMENT_STATUS_LABELS: Record<(typeof DOCUMENT_STATUSES)[number], string> = {
  uploaded: 'Uploaded',
  queued: 'Queued',
  processing: 'Processing',
  partially_processed: 'Partially processed',
  completed: 'Completed',
  failed: 'Failed',
  deletion_pending: 'Deletion pending',
  deleted: 'Deleted',
};

export const NOTE_STATUS_LABELS: Record<(typeof NOTE_STATUSES)[number], string> = {
  draft: 'Draft',
  generated: 'Generated',
  needs_review: 'Needs review',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const NOTE_KIND_LABELS: Record<(typeof NOTE_KINDS)[number], string> = {
  chapter_notes: 'Chapter notes',
  revision_summary: 'Short revision summary',
  important_facts: 'Important facts, dates, names and figures',
  flashcards: 'Flashcards',
  mnemonics: 'Mnemonics',
  mcq_drafts: 'MCQ drafts',
  predicted_questions: 'Likely examination questions (AI prediction)',
  freeform: 'Free note',
};

export const MAPPING_STATUS_LABELS: Record<(typeof MAPPING_STATUSES)[number], string> = {
  unmapped: 'Not mapped to a syllabus topic',
  suggested: 'Suggested mapping, not confirmed',
  confirmed: 'Confirmed mapping',
};
