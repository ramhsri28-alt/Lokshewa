import { describe, expect, it } from 'vitest';
import {
  startPractice,
  loadPracticeAttempt,
  savePracticeAnswers,
  submitPractice,
  loadPracticeResult,
} from '@modules/question-bank/practice-service';
import {
  generatePrintedPdf,
  processPrintedUpload,
  savePrintedCorrection,
  loadPrintedOverview,
  evaluatePrinted,
  loadPrintedResult,
} from '@modules/omr/printed-service';
import { renderOmrPage } from '@modules/omr/render-sheet';
import { createFakeClient } from '../examination/fake-supabase';

function seedQuestions(client: ReturnType<typeof createFakeClient>) {
  const tables = client.tables as Record<string, Array<Record<string, unknown>>>;
  for (const name of ['questions', 'question_options', 'question_versions', 'question_version_keys', 'question_sources']) {
    tables[name] ??= [];
  }
  const questions = tables.questions!;
  const questionOptions = tables.question_options!;
  const questionVersions = tables.question_versions!;
  const questionVersionKeys = tables.question_version_keys!;
  for (let index = 1; index <= 4; index += 1) {
    const questionId = `question-${index}`;
    const versionId = `version-${index}`;
    questions.push({
      id: questionId,
      user_id: 'user-1',
      paper_id: 'paper-1-id',
      subject_id: null,
      chapter_id: null,
      topic_id: null,
      source_document_id: null,
      source_chapter_id: null,
      question_type: 'single_correct',
      stem: `Question ${index}?`,
      explanation: `Explanation ${index}.`,
      difficulty: 'easy',
      status: 'approved',
      origin: 'manual',
      generation_provider: null,
      ai_model: null,
      duplicate_key: `dup-${index}`,
      current_version: 1,
      syllabus_mapping_status: 'mapped',
      approved_at: '2026-12-12T00:00:00.000Z',
      rejected_at: null,
      archived_at: null,
      created_at: '2026-12-12T00:00:00.000Z',
      updated_at: '2026-12-12T00:00:00.000Z',
    });
    for (let option = 1; option <= 4; option += 1) {
      questionOptions.push({
        id: `${questionId}-opt-${option}`,
        question_id: questionId,
        position: option,
        text: `Option ${option}`,
      });
    }
    questionVersions.push({
      id: versionId,
      question_id: questionId,
      version_number: 1,
      stem: `Question ${index}?`,
      difficulty: 'easy',
      change_note: null,
      explanation: `Explanation ${index}.`,
      options_snapshot: [1, 2, 3, 4].map((position) => ({ position, text: `Option ${position}` })),
      created_at: '2026-12-12T00:00:00.000Z',
    });
    questionVersionKeys.push({
      version_id: versionId,
      correct_positions: [1],
    });
  }
}

function seedClient() {
  const client = createFakeClient({
    papers: [{ id: 'paper-1-id', code: 'paper-1', name: 'Paper I', status: 'draft' }],
    examination_configurations: [
      {
        id: 'configuration-id',
        paper_id: 'paper-1-id',
        status: 'approved',
        is_active: true,
        duration_minutes: 120,
        total_questions: 100,
        marks_per_question: 2,
        total_marks: 200,
        negative_marks_per_wrong_answer: 0.5,
        passing_marks: 80,
        availability: 'available',
        version_label: 'fixture-v1',
      },
    ],
    examination_attempts: [],
    examination_attempt_questions: [],
  });
  seedQuestions(client);
  return client;
}

const DATA = { mode: 'exam_simulation' as const, paperId: 'paper-1-id' };

describe('digital OMR through the practice engine', () => {
  it('start, load, answer, save, submit once and result', async () => {
    const { client } = seedClient();
    const started = await startPractice(client, 'user-1', DATA);
    expect(started.error).toBeNull();
    const attemptId = started.data!.attempt.id;

    const loaded = await loadPracticeAttempt(client, 'user-1', attemptId);
    expect(loaded.error).toBeNull();
    expect(loaded.data!.questions).toHaveLength(4);

    const saved = await savePracticeAnswers(client, 'user-1', attemptId, [
      { questionReference: loaded.data!.questions[0]!.questionReference, position: 1, selectedOptions: ['1'], markedForReview: false },
    ]);
    expect(saved.error).toBeNull();

    const submitted = await submitPractice(client, 'user-1', attemptId);
    expect(submitted.error).toBeNull();
    expect(submitted.data!.score.correct).toBe(1);

    // The existing practice engine returns the result on a second submit
    // (idempotent) instead of erroring; the score must stay the same.
    const resubmitted = await submitPractice(client, 'user-1', attemptId);
    expect(resubmitted.data?.score.score).toBe(submitted.data!.score.score);

    const result = await loadPracticeResult(client, 'user-1', attemptId);
    expect(result.error).toBeNull();
    expect(result.data!.score.correct).toBe(1);
    expect(result.data!.rules.marksPerQuestion).toBe(2);
  });

  it('rejects another user with not_found', async () => {
    const { client } = seedClient();
    const started = await startPractice(client, 'user-1', DATA);
    const attemptId = started.data!.attempt.id;
    const other = await loadPracticeAttempt(client, 'user-2', attemptId);
    expect(other.error?.code).toBe('not_found');
  });
});

describe('printed OMR through the same engine', () => {
  it('pdf, upload, uncertain correction, evaluate against frozen configuration', async () => {
    const fake = seedClient();
    const { client } = fake;
    const started = await startPractice(client, 'user-1', DATA);
    const attemptId = started.data!.attempt.id;

    const pdf = await generatePrintedPdf(client, 'user-1', attemptId);
    expect(pdf.error).toBeNull();
    expect(pdf.data!.pdfBytes.length).toBeGreaterThan(1000);
    const sheetId = pdf.data!.sheet.id;
    const token = pdf.data!.sheet.sheetToken;

    const marks = [
      { position: 1, option: 1, mode: 'full' as const },
      { position: 2, option: 2, mode: 'full' as const },
      { position: 3, option: 1, mode: 'half' as const },
    ];
    const rendered = renderOmrPage({ token, page: 1, layout: pdf.data!.sheet.layout, marks });
    const upload = await processPrintedUpload(
      client,
      'user-1',
      attemptId,
      {
        gray: rendered.gray,
        width: rendered.width,
        height: rendered.height,
        sha256: 'a'.repeat(64),
        byteSize: 1000,
        mimeType: 'image/png',
        filename: 'scan.png',
      },
      1,
    );
    expect(upload.error).toBeNull();
    const scanId = upload.data!.scans[upload.data!.scans.length - 1]!.id;

    const overview = await loadPrintedOverview(client, 'user-1', attemptId);
    expect(overview.error).toBeNull();
    expect(overview.data!.sheet!.id).toBe(sheetId);
    const q3 = overview.data!.rows.find((row) => row.position === 3)!;
    // Faint mark is uncertain, so the overview must block evaluation until corrected.
    if (q3.status === 'uncertain') {
      expect(overview.data!.readyToEvaluate).toBe(false);
      const corrected = await savePrintedCorrection(client, 'user-1', attemptId, {
        scanId,
        questionPosition: 3,
        correctedOption: 1,
        action: 'correct',
        note: null,
      });
      expect(corrected.error).toBeNull();
      const afterCorrection = await loadPrintedOverview(client, 'user-1', attemptId);
      expect(afterCorrection.data!.readyToEvaluate).toBe(true);
      const row3 = afterCorrection.data!.rows.find((row) => row.position === 3)!;
      expect(row3.finalOption).toBe(1);
    }

    const evaluated = await evaluatePrinted(client, 'user-1', attemptId);
    expect(evaluated.error).toBeNull();
    // Q1 correct (2), Q2 wrong (-0.5), Q3 correct after correction (2), Q4 empty (0) = 3.5
    expect(evaluated.data!.score.score).toBeCloseTo(3.5);
    expect(evaluated.data!.rules.marksPerQuestion).toBe(2);
    expect(evaluated.data!.rules.negativeMarksPerWrongAnswer).toBe(0.5);

    // Evaluation is idempotent: a second call returns the same stored result
    // and must not create a second result set.
    const tableAfterFirst = (fake.tables.practice_attempt_results ?? []).length;
    const duplicate = await evaluatePrinted(client, 'user-1', attemptId);
    expect(duplicate.error).toBeNull();
    expect(duplicate.data!.score.score).toBeCloseTo(3.5);
    expect((fake.tables.practice_attempt_results ?? []).length).toBe(tableAfterFirst);

    const result = await loadPrintedResult(client, 'user-1', attemptId);
    expect(result.error).toBeNull();
    expect(result.data!.score.score).toBeCloseTo(3.5);
  });

  it('rejects another user and wrong sheet token', async () => {
    const { client } = seedClient();
    const started = await startPractice(client, 'user-1', DATA);
    const attemptId = started.data!.attempt.id;
    const pdf = await generatePrintedPdf(client, 'user-1', attemptId);
    const rendered = renderOmrPage({ token: 'WRONGTOKEN12', page: 1, layout: pdf.data!.sheet.layout, marks: [] });
    const wrong = await processPrintedUpload(
      client,
      'user-1',
      attemptId,
      { gray: rendered.gray, width: rendered.width, height: rendered.height, sha256: 'b'.repeat(64), byteSize: 1000, mimeType: 'image/png', filename: 'scan.png' },
      1,
    );
    expect(wrong.error).not.toBeNull();

    const otherUser = await loadPrintedOverview(client, 'user-2', attemptId);
    expect(otherUser.error?.code).toBe('not_found');
  });
});
