/**
 * Fixed OMR values.
 *
 * Every value here is a technical layout or detection setting. None of them is an
 * official examination rule. Detection thresholds are recorded on each processed
 * scan so a result can be explained later.
 */

export const OMR_SCAN_STATUSES = [
  'uploaded',
  'processing',
  'needs_review',
  'ready',
  'superseded',
  'failed',
] as const;

export const OMR_DETECTION_STATUSES = [
  'clear',
  'empty',
  'multiple',
  'uncertain',
  'out_of_range',
] as const;

export const OMR_CORRECTION_ACTIONS = [
  'accept',
  'correct',
  'invalidate',
  'unanswered',
] as const;

export const OMR_ERROR_CODES = [
  'invalid_file',
  'file_too_large',
  'unsupported_format',
  'image_too_small',
  'image_too_large',
  'alignment_failed',
  'identity_failed',
  'page_mismatch',
  'wrong_sheet',
  'unreadable',
  'processing_failed',
] as const;

/** A4 in PostScript points. The printable sheet uses this page box. */
export const OMR_PAGE = { width: 595.28, height: 841.89 } as const;

export const OMR_LAYOUT = {
  /** Questions per printed page: 3 columns of 20 rows. */
  rowsPerPage: 20,
  columnsPerPage: 3,
  /** Solid square registration markers, in points. */
  fiducialSize: 10,
  fiducialInset: 24,
  /** Machine-readable identity block, in points. */
  idColumns: 12,
  idRows: 8,
  idCell: 4,
  idGap: 0.5,
  /** Answer bubble geometry, in points. */
  bubbleRadius: 5,
  bubbleSpacing: 15,
  bubbleFirstOffset: 34,
  rowHeight: 34,
  columnWidth: 170,
  gridLeft: 36,
  gridTop: 760,
} as const;

export const OMR_LIMITS = {
  /** 10 MB per scan. Comfortably inside the private bucket limit. */
  scanBytesMax: 10 * 1024 * 1024,
  /** Images are decoded after a resize, but an absurd source is refused first. */
  sourcePixelsMax: 40_000_000,
  /** A4 at about 150 DPI. Below this a bubble cannot be read reliably. */
  minImageWidth: 700,
  minImageHeight: 900,
  /** The detector works on a resized copy so memory stays bounded. */
  workingWidthMax: 1400,
  /** A printed page holds 60 questions; 500 is a hard bound for the whole sheet. */
  questionsPerSheetMax: 500,
  /** A detection fill ratio at or above this is a filled bubble. */
  fillThreshold: 0.5,
  /** Between this and the fill threshold a mark is uncertain, never accepted. */
  possibleThreshold: 0.22,
  /** These thresholds are settings, not examination rules. */
  confidenceReviewBelow: 0.6,
} as const;

export const OMR_SHEET_STATUS = ['active', 'archived'] as const;

export const OMR_STATUS_LABELS: Record<(typeof OMR_SCAN_STATUSES)[number], string> = {
  uploaded: 'Uploaded',
  processing: 'Processing',
  needs_review: 'Needs review',
  ready: 'Ready to evaluate',
  superseded: 'Replaced by a newer scan',
  failed: 'Failed',
};

export const OMR_DETECTION_LABELS: Record<(typeof OMR_DETECTION_STATUSES)[number], string> = {
  clear: 'One clear mark',
  empty: 'No mark',
  multiple: 'More than one mark',
  uncertain: 'Uncertain mark',
  out_of_range: 'Mark outside the options',
};

export const OMR_ERROR_MESSAGES: Record<(typeof OMR_ERROR_CODES)[number], string> = {
  invalid_file: 'The file is empty or is not an image.',
  file_too_large: `A scan must be at most ${Math.round(OMR_LIMITS.scanBytesMax / (1024 * 1024))} MB.`,
  unsupported_format: 'Only PNG and JPEG images are accepted.',
  image_too_small: 'The image is too small. Scan again at about 150 DPI or higher.',
  image_too_large: 'The image is too large. Scan at about 150 to 300 DPI.',
  alignment_failed: 'The four corner markers were not found. Photograph the whole sheet on a plain background.',
  identity_failed: 'The identity block could not be read. Scan again, flatter and sharper.',
  page_mismatch: 'This page belongs to a different position in the sheet.',
  wrong_sheet: 'This scan belongs to another printed sheet.',
  unreadable: 'The image could not be read as a picture.',
  processing_failed: 'Detection did not finish. Try a clearer image.',
};
