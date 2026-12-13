import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  OmrCorrection,
  OmrCorrectionAction,
  OmrDetection,
  OmrDetectionStatus,
  OmrErrorCode,
  OmrPageLayout,
  OmrScan,
  OmrScanStatus,
  OmrSheet,
} from '../../shared/types/omr';
import { mapDatabaseError } from './errors';

/**
 * OMR scan, sheet, detection and correction rows.
 *
 * Sheets are the frozen template for one attempt. Scans are pages uploaded
 * against a sheet. Detections are the machine reading and are never changed.
 * Corrections are append-only rows; the latest correction for a question wins
 * when the final answer set is built.
 */

const SHEET_COLUMNS =
  'id, user_id, attempt_id, sheet_token, question_count, page_count, layout, created_at, updated_at';
const SCAN_COLUMNS =
  'id, user_id, sheet_id, page_number, storage_path, original_filename, mime_type, byte_size, checksum, status, error_code, error_message, image_width, image_height, quality, detected_markers, processed_at, superseded_at, created_at, updated_at';
const DETECTION_COLUMNS =
  'id, scan_id, question_reference, question_position, page_number, detected_options, detected_option, confidence, status, reason, fill_ratios, created_at';
const CORRECTION_COLUMNS =
  'id, scan_id, question_reference, question_position, previous_option, corrected_option, action, note, source, created_at';

interface SheetRow {
  id: string;
  user_id: string;
  attempt_id: string;
  sheet_token: string;
  question_count: number;
  page_count: number;
  layout: unknown;
  created_at: string;
  updated_at: string;
}

interface ScanRow {
  id: string;
  user_id: string;
  sheet_id: string;
  page_number: number;
  storage_path: string;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  checksum: string;
  status: string;
  error_code: string | null;
  error_message: string | null;
  image_width: number | null;
  image_height: number | null;
  quality: unknown;
  detected_markers: number | null;
  processed_at: string | null;
  superseded_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DetectionRow {
  id: string;
  scan_id: string;
  question_reference: string;
  question_position: number;
  page_number: number;
  detected_options: number[] | null;
  detected_option: number | null;
  confidence: number | string;
  status: string;
  reason: string | null;
  fill_ratios: unknown;
  created_at: string;
}

interface CorrectionRow {
  id: string;
  scan_id: string;
  question_reference: string;
  question_position: number;
  previous_option: number | null;
  corrected_option: number | null;
  action: string;
  note: string | null;
  source: string | null;
  created_at: string;
}

function asLayout(value: unknown): OmrPageLayout {
  return (value && typeof value === 'object' ? value : {}) as OmrPageLayout;
}

function toSheet(row: SheetRow): OmrSheet {
  return {
    id: row.id,
    userId: row.user_id,
    attemptId: row.attempt_id,
    paperId: '',
    sheetToken: row.sheet_token,
    questionCount: row.question_count,
    pageCount: row.page_count,
    layout: asLayout(row.layout),
    createdAt: row.created_at,
  };
}

function toScan(row: ScanRow): OmrScan {
  return {
    id: row.id,
    userId: row.user_id,
    sheetId: row.sheet_id,
    sheetToken: '',
    pageNumber: row.page_number,
    storagePath: row.storage_path,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    checksum: row.checksum,
    status: row.status as OmrScanStatus,
    errorCode: (row.error_code as OmrErrorCode | null) ?? null,
    errorMessage: row.error_message,
    imageWidth: row.image_width,
    imageHeight: row.image_height,
    quality:
      row.quality && typeof row.quality === 'object'
        ? (row.quality as Record<string, unknown>)
        : {},
    detectedMarkers: row.detected_markers ?? 0,
    processedAt: row.processed_at,
    supersededAt: row.superseded_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDetection(row: DetectionRow): OmrDetection {
  return {
    id: row.id,
    scanId: row.scan_id,
    questionReference: row.question_reference,
    questionPosition: row.question_position,
    pageNumber: row.page_number,
    detectedOptions: row.detected_options ?? [],
    detectedOption: row.detected_option,
    confidence: Number(row.confidence) || 0,
    status: row.status as OmrDetectionStatus,
    reason: row.reason,
    fillRatios: Array.isArray(row.fill_ratios) ? (row.fill_ratios as number[]) : [],
    createdAt: row.created_at,
  };
}

function toCorrection(row: CorrectionRow): OmrCorrection {
  return {
    id: row.id,
    scanId: row.scan_id,
    questionReference: row.question_reference,
    previousOption: row.previous_option,
    correctedOption: row.corrected_option,
    action: row.action as OmrCorrectionAction,
    note: row.note,
    createdAt: row.created_at,
  };
}

// ---- Sheets ---------------------------------------------------------------

export async function insertOmrSheet(
  client: SupabaseClient,
  sheet: {
    user_id: string;
    attempt_id: string;
    sheet_token: string;
    question_count: number;
    page_count: number;
    layout: OmrPageLayout;
  },
): Promise<ApiResult<OmrSheet>> {
  const { data, error } = await client
    .from('examination_omr_sheets')
    .insert({
      user_id: sheet.user_id,
      attempt_id: sheet.attempt_id,
      sheet_token: sheet.sheet_token,
      question_count: sheet.question_count,
      page_count: sheet.page_count,
      layout: sheet.layout,
    })
    .select(SHEET_COLUMNS)
    .single<SheetRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toSheet(data), error: null };
}

export async function getSheetForAttempt(
  client: SupabaseClient,
  attemptId: string,
): Promise<ApiResult<OmrSheet | null>> {
  const { data, error } = await client
    .from('examination_omr_sheets')
    .select(SHEET_COLUMNS)
    .eq('attempt_id', attemptId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<SheetRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toSheet(data) : null, error: null };
}

export async function getSheetById(
  client: SupabaseClient,
  sheetId: string,
): Promise<ApiResult<OmrSheet | null>> {
  const { data, error } = await client
    .from('examination_omr_sheets')
    .select(SHEET_COLUMNS)
    .eq('id', sheetId)
    .maybeSingle<SheetRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toSheet(data) : null, error: null };
}

// ---- Scans ----------------------------------------------------------------

export async function insertOmrScan(
  client: SupabaseClient,
  scan: {
    user_id: string;
    sheet_id: string;
    page_number: number;
    storage_path: string;
    original_filename: string;
    mime_type: string;
    byte_size: number;
    checksum: string;
    image_width: number | null;
    image_height: number | null;
    quality: Record<string, unknown>;
    detected_markers: number;
    status: OmrScanStatus;
    error_code: OmrErrorCode | null;
    error_message: string | null;
  },
): Promise<ApiResult<OmrScan>> {
  const { data, error } = await client
    .from('examination_omr_scans')
    .insert({
      user_id: scan.user_id,
      sheet_id: scan.sheet_id,
      page_number: scan.page_number,
      storage_path: scan.storage_path,
      original_filename: scan.original_filename,
      mime_type: scan.mime_type,
      byte_size: scan.byte_size,
      checksum: scan.checksum,
      image_width: scan.image_width,
      image_height: scan.image_height,
      quality: scan.quality,
      detected_markers: scan.detected_markers,
      status: scan.status,
      error_code: scan.error_code,
      error_message: scan.error_message,
      processed_at: new Date().toISOString(),
    })
    .select(SCAN_COLUMNS)
    .single<ScanRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toScan(data), error: null };
}

export async function getOmrScan(
  client: SupabaseClient,
  scanId: string,
): Promise<ApiResult<OmrScan | null>> {
  const { data, error } = await client
    .from('examination_omr_scans')
    .select(SCAN_COLUMNS)
    .eq('id', scanId)
    .maybeSingle<ScanRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toScan(data) : null, error: null };
}

export async function listScansForAttempt(
  client: SupabaseClient,
  attemptId: string,
): Promise<ApiResult<OmrScan[]>> {
  const sheet = await getSheetForAttempt(client, attemptId);
  if (sheet.error) return { data: null, error: sheet.error };
  if (!sheet.data) return { data: [], error: null };
  const { data, error } = await client
    .from('examination_omr_scans')
    .select(SCAN_COLUMNS)
    .eq('sheet_id', sheet.data.id)
    .order('page_number', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as ScanRow[] | null) ?? []).map(toScan), error: null };
}

// ---- Detections -----------------------------------------------------------

export interface NewDetection {
  questionReference: string;
  position: number;
  page: number;
  detectedOptions: number[];
  detectedOption: number | null;
  confidence: number;
  status: string;
  reason: string | null;
  fillRatios: number[];
}

export async function insertOmrDetections(
  client: SupabaseClient,
  scanId: string,
  readings: readonly NewDetection[],
): Promise<ApiResult<OmrDetection[]>> {
  // The `confidence` column is numeric(3,3): exactly 1 does not fit and the
  // insert fails with numeric field overflow. Detectors routinely report a
  // perfectly certain reading as 1, so clamp to the storable range here.
  const storableConfidence = (value: number): number =>
    Math.min(0.999, Math.max(0, value));
  const rows = readings.map((reading) => ({
    scan_id: scanId,
    question_reference: reading.questionReference,
    question_position: reading.position,
    page_number: reading.page,
    detected_options: reading.detectedOptions,
    detected_option: reading.detectedOption,
    confidence: storableConfidence(reading.confidence),
    status: reading.status,
    reason: reading.reason,
    fill_ratios: reading.fillRatios,
  }));
  const { data, error } = await client
    .from('examination_omr_detections')
    .insert(rows)
    .select(DETECTION_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as DetectionRow[] | null) ?? []).map(toDetection), error: null };
}

export async function listDetectionsForScan(
  client: SupabaseClient,
  scanId: string,
): Promise<ApiResult<OmrDetection[]>> {
  const { data, error } = await client
    .from('examination_omr_detections')
    .select(DETECTION_COLUMNS)
    .eq('scan_id', scanId)
    .order('question_position', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as DetectionRow[] | null) ?? []).map(toDetection), error: null };
}

// ---- Corrections ----------------------------------------------------------

export async function insertOmrCorrection(
  client: SupabaseClient,
  correction: {
    scan_id: string;
    question_reference: string;
    question_position: number;
    previous_option: number | null;
    corrected_option: number | null;
    action: OmrCorrectionAction;
    note: string | null;
    source: 'machine' | 'manual';
  },
): Promise<ApiResult<OmrCorrection>> {
  const { data, error } = await client
    .from('examination_omr_corrections')
    .insert({
      scan_id: correction.scan_id,
      question_reference: correction.question_reference,
      question_position: correction.question_position,
      previous_option: correction.previous_option,
      corrected_option: correction.corrected_option,
      action: correction.action,
      note: correction.note,
      source: correction.source,
    })
    .select(CORRECTION_COLUMNS)
    .single<CorrectionRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toCorrection(data), error: null };
}

export async function listOmrCorrections(
  client: SupabaseClient,
  scanId: string,
): Promise<ApiResult<OmrCorrection[]>> {
  const { data, error } = await client
    .from('examination_omr_corrections')
    .select(CORRECTION_COLUMNS)
    .eq('scan_id', scanId)
    .order('created_at', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as CorrectionRow[] | null) ?? []).map(toCorrection), error: null };
}

// ---- Overview -------------------------------------------------------------

export async function getOmrScanOverview(
  client: SupabaseClient,
  scanId: string,
): Promise<ApiResult<{
  scan: OmrScan;
  sheet: OmrSheet | null;
  detections: OmrDetection[];
  corrections: OmrCorrection[];
}>> {
  const scan = await getOmrScan(client, scanId);
  if (scan.error) return { data: null, error: scan.error };
  if (!scan.data) return { data: null, error: { code: 'not_found', message: 'Scan not found.' } };

  const sheet = await getSheetById(client, scan.data.sheetId);
  if (sheet.error) return { data: null, error: sheet.error };

  const detections = await listDetectionsForScan(client, scanId);
  if (detections.error) return { data: null, error: detections.error };

  const corrections = await listOmrCorrections(client, scanId);
  if (corrections.error) return { data: null, error: corrections.error };

  return {
    data: {
      scan: scan.data,
      sheet: sheet.data,
      detections: detections.data ?? [],
      corrections: corrections.data ?? [],
    },
    error: null,
  };
}
