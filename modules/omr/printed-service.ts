import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import type {
  OmrCorrection,
  OmrDetection,
  OmrPageLayout,
  OmrScan,
  OmrSheet,
} from '../../shared/types/omr';
import type { PracticeAttempt, PracticeResultView } from '../../shared/types/question-bank';
import { buildPageLayout, isUsableLayout } from './layout';
import { randomOmrToken } from './id-block';
import { buildOmrSheetPdf } from './sheet-pdf';
import { detectOmrPage, type DetectorQuestionReading } from './detector';
import {
  getPracticeAttemptForUser,
  gradeAttempt,
  insertPracticeResults,
  listPracticeResults,
  listAttemptQuestions,
  listVersionExplanations,
  updatePracticeAttempt,
} from '../../services/database/practice-repository';
import { listSourcesForQuestions } from '../../services/database/questions-repository';
import { evaluateResponse, hasPassed } from '../examination/scoring';
import { rulesFromSnapshot, summarizePractice } from '../question-bank/practice';
import {
  getSheetForAttempt,
  insertOmrCorrection,
  insertOmrDetections,
  insertOmrScan,
  insertOmrSheet,
  listDetectionsForScan,
  listOmrCorrections,
  listScansForAttempt,
} from '../../services/database/omr-repository';

function fail<T>(code: ApiError['code'], message: string): ApiResult<T> {
  return { data: null, error: { code, message } };
}

export interface PrintedReviewRow {
  position: number;
  questionReference: string;
  page: number;
  status: OmrDetection['status'];
  detectedOption: number | null;
  detectedOptions: number[];
  confidence: number;
  reason: string | null;
  /** Latest manual correction for this question, if any. */
  correction: OmrCorrection | null;
  /** Final option after machine reading plus corrections. Null means unanswered. */
  finalOption: number | null;
  /** True when the final option may be graded. */
  resolved: boolean;
  /** Frozen option count for this question (from its snapshot/option_count). */
  optionCount: number;
}

export interface PrintedOverview {
  attempt: PracticeAttempt;
  sheet: OmrSheet | null;
  scans: OmrScan[];
  /** One row per frozen question, merged across pages. */
  rows: PrintedReviewRow[];
  readyToEvaluate: boolean;
  blockedReasons: string[];
  evaluated: boolean;
  result: PracticeResultView | null;
}

interface CorrectionWithPosition extends OmrCorrection {
  questionPosition: number;
}

function finalOptionOf(
  detection: OmrDetection | undefined,
  correction: CorrectionWithPosition | undefined,
): { finalOption: number | null; resolved: boolean } {
  if (correction) {
    if (correction.action === 'invalidate' || correction.action === 'unanswered') {
      return { finalOption: null, resolved: true };
    }
    if (correction.correctedOption !== null) {
      return { finalOption: correction.correctedOption, resolved: true };
    }
    if (correction.action === 'accept' && detection?.detectedOption !== null && detection?.detectedOption !== undefined) {
      return { finalOption: detection.detectedOption, resolved: true };
    }
    return { finalOption: null, resolved: false };
  }
  if (!detection) return { finalOption: null, resolved: false };
  if (detection.status === 'clear' && detection.detectedOption !== null) {
    return { finalOption: detection.detectedOption, resolved: true };
  }
  if (detection.status === 'empty') return { finalOption: null, resolved: true };
  return { finalOption: null, resolved: false };
}

async function loadPrintedBundle(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<{ attempt: PracticeAttempt; sheet: OmrSheet | null; scans: OmrScan[] }>> {
  const attempt = await getPracticeAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');

  const sheet = await getSheetForAttempt(client, attemptId);
  if (sheet.error) return { data: null, error: sheet.error };

  const scans = await listScansForAttempt(client, attemptId);
  if (scans.error) return { data: null, error: scans.error };

  return { data: { attempt: attempt.data, sheet: sheet.data, scans: scans.data ?? [] }, error: null };
}

async function collectRows(
  client: SupabaseClient,
  attemptId: string,
  scans: readonly OmrScan[],
): Promise<ApiResult<{ rows: PrintedReviewRow[]; detections: OmrDetection[]; correctionsByScan: Map<string, OmrCorrection[]> }>> {
  const detectionsByPosition = new Map<number, OmrDetection>();
  const allDetections: OmrDetection[] = [];
  const correctionsByScan = new Map<string, OmrCorrection[]>();
  const correctionByPosition = new Map<number, CorrectionWithPosition>();

  for (const scan of scans) {
    const detections = await listDetectionsForScan(client, scan.id);
    if (detections.error) return { data: null, error: detections.error };
    for (const detection of detections.data ?? []) {
      allDetections.push(detection);
      detectionsByPosition.set(detection.questionPosition, detection);
    }
    const corrections = await listOmrCorrections(client, scan.id);
    if (corrections.error) return { data: null, error: corrections.error };
    correctionsByScan.set(scan.id, corrections.data ?? []);
    // listOmrCorrections returns domain rows without position; reload raw order by scan.
    // Position is recovered from the detection lookup below via scan page questions.
  }

  // Corrections need their position. The domain type omits it, so read positions
  // from the stored rows through a second pass on the raw table.
  for (const scan of scans) {
    const { data, error } = await client
      .from('examination_omr_corrections')
      .select('id, scan_id, question_reference, question_position, previous_option, corrected_option, action, note, created_at')
      .eq('scan_id', scan.id)
      .order('created_at', { ascending: true });
    if (error) return { data: null, error: { code: 'server_error', message: error.message } };
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      const correction: CorrectionWithPosition = {
        id: row.id as string,
        scanId: row.scan_id as string,
        questionReference: row.question_reference as string,
        questionPosition: row.question_position as number,
        previousOption: (row.previous_option as number | null) ?? null,
        correctedOption: (row.corrected_option as number | null) ?? null,
        action: row.action as OmrCorrection['action'],
        note: (row.note as string | null) ?? null,
        createdAt: row.created_at as string,
      };
      correctionByPosition.set(correction.questionPosition, correction);
    }
  }

  const questions = await listAttemptQuestions(client, attemptId);
  if (questions.error) return { data: null, error: questions.error };

  const rows: PrintedReviewRow[] = (questions.data ?? []).map((question) => {
    const detection = detectionsByPosition.get(question.position);
    const correction = correctionByPosition.get(question.position);
    const { finalOption, resolved } = finalOptionOf(detection, correction);
    return {
      position: question.position,
      questionReference: question.questionReference,
      page: detection?.pageNumber ?? 1,
      status: detection?.status ?? 'empty',
      detectedOption: detection?.detectedOption ?? null,
      detectedOptions: detection?.detectedOptions ?? [],
      confidence: detection?.confidence ?? 0,
      reason: detection?.reason ?? null,
      correction: correction ?? null,
      finalOption,
      resolved,
      optionCount: question.optionCount ?? question.snapshot.options.length,
    };
  });

  return { data: { rows, detections: allDetections, correctionsByScan }, error: null };
}

// ---- PDF ------------------------------------------------------------------

export async function generatePrintedPdf(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<{ pdfBytes: Uint8Array; sheet: OmrSheet; pageCount: number }>> {
  const bundle = await loadPrintedBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt } = bundle.data!;

  if (attempt.status === 'submitted' || attempt.status === 'evaluated' || attempt.status === 'abandoned') {
    return fail('conflict', 'This attempt is closed. A printed sheet cannot be generated now.');
  }

  const questions = await listAttemptQuestions(client, attemptId);
  if (questions.error) return { data: null, error: questions.error };
  const frozen = questions.data ?? [];
  if (frozen.length === 0) return fail('conflict', 'This attempt has no questions.');

  const token = randomOmrToken();
  const layout = buildPageLayout(
    frozen.map((question) => ({
      questionReference: question.questionReference,
      questionVersionId: question.questionVersionId,
      optionCount: question.optionCount ?? question.snapshot.options.length,
    })),
  );
  if (!isUsableLayout(layout)) return fail('processing_failed', 'The generated sheet layout is not usable.');

  const pdfBytes = buildOmrSheetPdf({
    title: 'Loksewa OMR Examination',
    subtitle: 'Fill one bubble per question with a dark pen. Keep all four corner markers visible.',
    sheetToken: token,
    layout,
  });

  const sheet = await insertOmrSheet(client, {
    user_id: userId,
    attempt_id: attemptId,
    sheet_token: token,
    question_count: frozen.length,
    page_count: layout.pageCount,
    layout,
  });
  if (sheet.error || !sheet.data) return { data: null, error: sheet.error ?? fail('processing_failed', 'Sheet save failed.').error! };

  return { data: { pdfBytes, sheet: sheet.data, pageCount: layout.pageCount }, error: null };
}

// ---- Upload ---------------------------------------------------------------

export async function processPrintedUpload(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  image: { gray: Uint8Array; width: number; height: number; sha256: string; byteSize: number; mimeType: string; filename: string },
  expectedPage: number | undefined,
): Promise<ApiResult<PrintedOverview>> {
  const bundle = await loadPrintedBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, sheet, scans } = bundle.data!;

  if (!sheet) return fail('conflict', 'Generate the printed PDF first, then upload a scan of it.');
  if (attempt.status === 'evaluated' || attempt.status === 'abandoned') {
    return fail('conflict', 'This attempt is already evaluated and cannot take a new scan.');
  }

  const layout: OmrPageLayout = sheet.layout;
  const result = detectOmrPage({
    gray: image.gray,
    width: image.width,
    height: image.height,
    layout,
    expectedToken: sheet.sheetToken,
    expectedPage,
  });

  if (!result.ok) {
    await insertOmrScan(client, {
      user_id: userId,
      sheet_id: sheet.id,
      page_number: expectedPage ?? 1,
      storage_path: `omr/${userId}/${attemptId}/failed-${Date.now()}`,
      original_filename: image.filename,
      mime_type: image.mimeType,
      byte_size: image.byteSize,
      checksum: image.sha256,
      image_width: image.width,
      image_height: image.height,
      quality: result.quality,
      detected_markers: result.markers,
      status: 'failed',
      error_code: result.errorCode,
      error_message: result.message,
    });
    return fail('processing_failed', result.message);
  }

  const scan = await insertOmrScan(client, {
    user_id: userId,
    sheet_id: sheet.id,
    page_number: result.pageNumber,
    storage_path: `omr/${userId}/${attemptId}/page-${result.pageNumber}`,
    original_filename: image.filename,
    mime_type: image.mimeType,
    byte_size: image.byteSize,
    checksum: image.sha256,
    image_width: image.width,
    image_height: image.height,
    quality: result.quality,
    detected_markers: result.markers,
    status: 'needs_review',
    error_code: null,
    error_message: null,
  });
  if (scan.error || !scan.data) return { data: null, error: scan.error ?? fail('server_error', 'Scan save failed.').error! };

  const readings: DetectorQuestionReading[] = result.readings;
  const inserted = await insertOmrDetections(client, scan.data.id, readings.map((reading) => ({
    questionReference: reading.questionReference,
    position: reading.position,
    page: reading.page,
    detectedOptions: reading.detectedOptions,
    detectedOption: reading.detectedOption,
    confidence: reading.confidence,
    status: reading.status,
    reason: reading.reason,
    fillRatios: reading.fillRatios,
  })));
  if (inserted.error) return { data: null, error: inserted.error };

  void scans;
  return loadPrintedOverview(client, userId, attemptId);
}

// ---- Corrections ----------------------------------------------------------

export async function savePrintedCorrection(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  input: {
    scanId: string;
    questionPosition: number;
    correctedOption: number | null;
    action: OmrCorrection['action'];
    note: string | null;
  },
): Promise<ApiResult<PrintedOverview>> {
  const bundle = await loadPrintedBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, scans } = bundle.data!;

  if (attempt.status === 'evaluated' || attempt.status === 'abandoned') {
    return fail('conflict', 'This attempt is already evaluated. Corrections are closed.');
  }

  const scan = scans.find((row) => row.id === input.scanId);
  if (!scan) return fail('not_found', 'That scan does not belong to this attempt.');

  const detections = await listDetectionsForScan(client, scan.id);
  if (detections.error) return { data: null, error: detections.error };
  const detection = (detections.data ?? []).find((row) => row.questionPosition === input.questionPosition);
  if (!detection) return fail('not_found', 'That question was not read on this scan.');

  if (
    input.correctedOption !== null &&
    input.correctedOption !== undefined &&
    !detection.detectedOptions.includes(input.correctedOption) &&
    input.action === 'correct'
  ) {
    // A correction may choose any printed option; options are validated against the frozen question below.
  }

  const questions = await listAttemptQuestions(client, attemptId);
  if (questions.error) return { data: null, error: questions.error };
  const question = (questions.data ?? []).find((row) => row.position === input.questionPosition);
  if (!question) return fail('not_found', 'That question is not part of this attempt.');
  if (
    input.correctedOption !== null &&
    !question.snapshot.options.some((option) => option.position === input.correctedOption)
  ) {
    return fail('invalid_input', 'The corrected option is not part of that question.');
  }

  const saved = await insertOmrCorrection(client, {
    scan_id: scan.id,
    question_reference: question.questionReference,
    question_position: input.questionPosition,
    previous_option: detection.detectedOption,
    corrected_option: input.correctedOption,
    action: input.action,
    note: input.note,
    source: 'manual',
  });
  if (saved.error) return { data: null, error: saved.error };

  return loadPrintedOverview(client, userId, attemptId);
}

// ---- Overview and evaluation ----------------------------------------------

export async function loadPrintedOverview(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<PrintedOverview>> {
  const bundle = await loadPrintedBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, sheet, scans } = bundle.data!;

  const collected = await collectRows(client, attemptId, scans);
  if (collected.error) return { data: null, error: collected.error };
  const rows = collected.data!.rows;

  const blockedReasons: string[] = [];
  if (!sheet) blockedReasons.push('Generate the printed PDF first.');
  if (scans.length === 0) blockedReasons.push('Upload a scan of the printed sheet.');
  const unresolved = rows.filter((row) => !row.resolved);
  if (unresolved.length > 0) {
    blockedReasons.push(`${unresolved.length} question(s) need a manual correction before evaluation.`);
  }

  let result: PracticeResultView | null = null;
  if (attempt.status === 'evaluated') {
    const loaded = await loadPrintedResult(client, userId, attemptId);
    if (loaded.error) return { data: null, error: loaded.error };
    result = loaded.data;
  }

  return {
    data: {
      attempt,
      sheet,
      scans,
      rows,
      readyToEvaluate: blockedReasons.length === 0 && rows.length > 0,
      blockedReasons,
      evaluated: attempt.status === 'evaluated',
      result,
    },
    error: null,
  };
}

/**
 * Write the final answer set (machine reading plus corrections) into the frozen
 * attempt questions, then grade through the existing `grade_practice_attempt`
 * path and record per-question results with the existing scoring rules.
 * Idempotent: a second call returns the stored result unchanged.
 */
export async function evaluatePrinted(client: SupabaseClient, userId: string, attemptId: string): Promise<ApiResult<PracticeResultView>> {
  const overview = await loadPrintedOverview(client, userId, attemptId);
  if (overview.error) return { data: null, error: overview.error };
  const data = overview.data!;
  const { attempt, rows } = data;

  if (attempt.status === 'evaluated') {
    return loadPrintedResult(client, userId, attemptId);
  }
  if (!data.readyToEvaluate) {
    return fail('conflict', data.blockedReasons[0] ?? 'This printed attempt cannot be evaluated yet.');
  }

  const rules = rulesFromSnapshot(attempt.configurationSnapshot);
  if (!rules) return fail('server_error', 'This attempt has no frozen examination rules.');

  // 1. Persist the final answer set into attempt questions (string options, as the grader expects).
  for (const row of rows) {
    const patch = {
      selected_options: row.finalOption === null ? [] : [String(row.finalOption)],
      is_answered: row.finalOption !== null,
    };
    const { error } = await client
      .from('examination_attempt_questions')
      .update(patch)
      .eq('attempt_id', attemptId)
      .eq('question_reference', row.questionReference)
      .eq('position', row.position);
    if (error) return { data: null, error: { code: 'server_error', message: error.message } };
  }

  // 2. Move the attempt to submitted so the grading RPC accepts it.
  if (attempt.status !== 'submitted') {
    const submitted = await updatePracticeAttempt(client, userId, attemptId, {
      status: 'submitted',
      submittedAt: new Date().toISOString(),
    });
    if (submitted.error) return { data: null, error: submitted.error };
  }

  // 3. Grade through the existing RPC.
  const graded = await gradeAttempt(client, attemptId);
  if (graded.error) return { data: null, error: graded.error };
  const gradedByReference = new Map((graded.data ?? []).map((row) => [row.questionReference, row]));

  // 4. Store per-question results once (unique per attempt + question).
  const existing = await listPracticeResults(client, attemptId);
  if (existing.error) return { data: null, error: existing.error };
  const have = new Set((existing.data ?? []).map((row) => row.questionReference));

  const questions = await listAttemptQuestions(client, attemptId);
  if (questions.error) return { data: null, error: questions.error };

  const missing: Array<Parameters<typeof insertPracticeResults>[2][number]> = [];
  for (const question of questions.data ?? []) {
    if (have.has(question.questionReference)) continue;
    const gradedRow = gradedByReference.get(question.questionReference);
    const answered = gradedRow?.answered ?? false;
    const isCorrect = gradedRow?.isCorrect ?? false;
    missing.push({
      questionReference: question.questionReference,
      questionId: question.questionId,
      questionVersionId: question.questionVersionId,
      answered,
      isCorrect,
      selectedOptions: question.selectedOptions ?? [],
      correctPositions: gradedRow?.correctPositions ?? [],
      awardedMarks: evaluateResponse(
        { answered, correct: isCorrect },
        rules.marksPerQuestion,
        rules.negativeMarksPerWrongAnswer,
      ),
    });
  }
  if (missing.length > 0) {
    const inserted = await insertPracticeResults(client, attemptId, missing);
    if (inserted.error) return { data: null, error: inserted.error };
  }

  // 5. Close the attempt with the frozen configuration totals.
  const results = await listPracticeResults(client, attemptId);
  if (results.error) return { data: null, error: results.error };
  const summary = summarizePractice(rules, results.data ?? []);
  const totalPenalty = (results.data ?? []).reduce(
    (total, row) => (row.answered && !row.isCorrect ? total + rules.negativeMarksPerWrongAnswer : total),
    0,
  );
  const finishedAt = new Date();
  const startedAt = attempt.startedAt ? new Date(attempt.startedAt).getTime() : finishedAt.getTime();
  const durationSeconds = Math.max(0, Math.round((finishedAt.getTime() - startedAt) / 1000));

  const evaluated = await updatePracticeAttempt(client, userId, attemptId, {
    status: 'evaluated',
    evaluatedAt: finishedAt.toISOString(),
    score: summary.score,
    maxScore: summary.maxScore,
    correctCount: summary.correct,
    wrongCount: summary.wrong,
    unansweredCount: summary.unanswered,
    negativeMarks: Number(totalPenalty.toFixed(2)),
    durationSeconds,
  });
  if (evaluated.error) return { data: null, error: evaluated.error };

  return loadPrintedResult(client, userId, attemptId);
}

export async function loadPrintedResult(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<PracticeResultView>> {
  const attempt = await getPracticeAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');
  const rules = rulesFromSnapshot(attempt.data.configurationSnapshot);
  if (!rules) return fail('server_error', 'This attempt has no frozen examination rules.');

  const questions = await listAttemptQuestions(client, attemptId);
  if (questions.error) return { data: null, error: questions.error };
  const results = await listPracticeResults(client, attemptId);
  if (results.error) return { data: null, error: results.error };
  const rows = results.data ?? [];

  const versionIds = (questions.data ?? [])
    .map((question) => question.questionVersionId)
    .filter((id): id is string => id !== null);
  const versions = await listVersionExplanations(client, versionIds);
  if (versions.error) return { data: null, error: versions.error };

  const questionIds = (questions.data ?? [])
    .map((question) => question.questionId)
    .filter((id): id is string => id !== null);
  const sources = await listSourcesForQuestions(client, questionIds);
  if (sources.error) return { data: null, error: sources.error };

  const explanations: Record<string, string | null> = {};
  const sourceMap: Record<string, import('../../shared/types/question-bank').QuestionSource[]> = {};
  for (const question of questions.data ?? []) {
    explanations[question.questionReference] =
      question.questionVersionId ? versions.data?.[question.questionVersionId]?.explanation ?? null : null;
    sourceMap[question.questionReference] = question.questionId
      ? sources.data?.[question.questionId] ?? []
      : [];
  }

  const summary = summarizePractice(rules, rows);
  return {
    data: {
      attempt: attempt.data,
      rules,
      score: {
        score: attempt.data.score ?? summary.score,
        maxScore: attempt.data.maxScore ?? summary.maxScore,
        correct: attempt.data.correctCount || summary.correct,
        wrong: attempt.data.wrongCount || summary.wrong,
        unanswered: attempt.data.unansweredCount || summary.unanswered,
        isNegative: (attempt.data.score ?? summary.score) < 0,
        passingMarks: rules.passingMarks,
        passed: hasPassed(attempt.data.score ?? summary.score, rules.passingMarks),
      },
      rows,
      questions: questions.data ?? [],
      explanations,
      sources: sourceMap,
    },
    error: null,
  };
}
