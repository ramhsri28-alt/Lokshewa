/**
 * OMR domain types. No framework imports.
 *
 * A sheet freezes the question order, option counts and bubble positions of one
 * attempt. A scan is one photographed or scanned page. Detections are the
 * machine's reading; corrections are separate, append-only and never overwrite
 * the machine reading.
 */

import type {
  OMR_CORRECTION_ACTIONS,
  OMR_DETECTION_STATUSES,
  OMR_ERROR_CODES,
  OMR_SCAN_STATUSES,
} from '../constants/omr';

export type OmrScanStatus = (typeof OMR_SCAN_STATUSES)[number];
export type OmrDetectionStatus = (typeof OMR_DETECTION_STATUSES)[number];
export type OmrCorrectionAction = (typeof OMR_CORRECTION_ACTIONS)[number];
export type OmrErrorCode = (typeof OMR_ERROR_CODES)[number];

export interface OmrPoint {
  x: number;
  y: number;
}

export interface OmrBubble {
  /** Option number, starting at 1. */
  option: number;
  x: number;
  y: number;
}

export interface OmrSheetQuestion {
  /** 1-based position in the frozen attempt order. */
  position: number;
  page: number;
  questionReference: string;
  questionVersionId: string | null;
  optionCount: number;
  bubbles: OmrBubble[];
}

export interface OmrIdBlock {
  x: number;
  y: number;
  columns: number;
  rows: number;
  cell: number;
  gap: number;
  bits: string;
}

/** The stored template. Enough to print the sheet and to check a scan later. */
export interface OmrPageLayout {
  version: 1;
  pageWidth: number;
  pageHeight: number;
  pageCount: number;
  questionsPerPage: number;
  questionCount: number;
  fiducials: OmrPoint[];
  idBlock: Omit<OmrIdBlock, 'bits'>;
  questions: OmrSheetQuestion[];
}

export interface OmrSheet {
  id: string;
  userId: string;
  attemptId: string;
  paperId: string;
  /** Short public token printed in the identity block. */
  sheetToken: string;
  questionCount: number;
  pageCount: number;
  layout: OmrPageLayout;
  createdAt: string;
}

export interface OmrScan {
  id: string;
  userId: string;
  sheetId: string;
  sheetToken: string;
  pageNumber: number;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  checksum: string;
  status: OmrScanStatus;
  errorCode: OmrErrorCode | null;
  errorMessage: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  quality: Record<string, unknown>;
  detectedMarkers: number;
  processedAt: string | null;
  supersededAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OmrDetection {
  id: string;
  scanId: string;
  questionReference: string;
  questionPosition: number;
  pageNumber: number;
  detectedOptions: number[];
  detectedOption: number | null;
  confidence: number;
  status: OmrDetectionStatus;
  reason: string | null;
  fillRatios: number[];
  createdAt: string;
}

export interface OmrCorrection {
  id: string;
  scanId: string;
  questionReference: string;
  previousOption: number | null;
  correctedOption: number | null;
  action: OmrCorrectionAction;
  note: string | null;
  createdAt: string;
}

export interface OmrScanDetail {
  scan: OmrScan;
  sheet: OmrSheet;
  detections: OmrDetection[];
  corrections: OmrCorrection[];
  /** True when every question is resolved enough to evaluate. */
  readyToEvaluate: boolean;
  blockedReasons: string[];
}

export interface OmrOverview {
  sheets: {
    id: string;
    attemptId: string;
    sheetToken: string;
    questionCount: number;
    pageCount: number;
    createdAt: string;
    scanCount: number;
  }[];
  attempts: {
    id: string;
    mode: string;
    paperId: string;
    status: string;
    createdAt: string;
    questionCount: number;
  }[];
  readySimulationPapers: { paperId: string; name: string; ready: boolean; reason: string }[];
}
