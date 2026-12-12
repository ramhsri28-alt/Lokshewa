/**
 * Extraction and OCR contracts.
 *
 * The document pipeline depends on these interfaces only, so a new file format
 * or a different OCR engine is an adapter, not a rewrite.
 */

import type { DocumentFormat } from './library';

export interface ExtractionSource {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
  format: DocumentFormat;
}

/** One opened document. Pages are read on demand, so a large file is not copied per page. */
export interface ExtractionSession {
  pageCount: number;
  /** Text layer of one page. An empty string means "no text found". */
  extractPage(pageNumber: number): Promise<string>;
  close(): Promise<void>;
}

export interface DocumentTextExtractor {
  readonly id: string;
  supports(format: DocumentFormat): boolean;
  open(source: ExtractionSource): Promise<ExtractionSession>;
}

export interface OcrRequest {
  bytes: Uint8Array;
  mimeType: string;
  pageNumber: number;
}

export interface OcrResult {
  text: string;
  /** 0..1 when the engine reports it, otherwise null. */
  confidence: number | null;
  engine: string;
}

export interface OcrEngine {
  readonly id: string;
  isAvailable(): boolean;
  extractText(request: OcrRequest): Promise<OcrResult>;
}
