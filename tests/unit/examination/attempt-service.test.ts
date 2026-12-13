import { describe, expect, it } from 'vitest';
import {
  buildConfigurationSnapshot,
  createAttempt,
  evaluateAttempt,
  loadAttempt,
  saveAnswers,
  startAttempt,
  submitAttempt,
} from '../../../modules/examination/attempt-service';
import { makeConfiguration } from './fixtures';
import {
  attemptRow,
  CONFIGURATION_ROW,
  createFakeClient,
  PAPER_ROW,
} from './fake-supabase';

/** All fixture values are made up for the test. No official rule is assumed. */

describe('attempt service', () => {
  it('refuses an attempt when the paper has no active configuration', async () => {
    const { client } = createFakeClient({ papers: [PAPER_ROW] });
    const result = await createAttempt(client, 'user-1', 'paper-1');
    expect(result.error?.code).toBe('examination_not_ready');
  });

  it('refuses an unknown paper code', async () => {
    const { client } = createFakeClient({ papers: [] });
    const result = await createAttempt(client, 'user-1', 'paper-2');
    expect(result.error?.code).toBe('not_found');
  });

  it('refuses a configuration that is approved but not open', async () => {
    const { client } = createFakeClient({
      papers: [PAPER_ROW],
      examination_configurations: [{ ...CONFIGURATION_ROW, availability: 'closed' }],
    });
    const result = await createAttempt(client, 'user-1', 'paper-1');
    expect(result.error?.code).toBe('examination_not_ready');
  });

  it('creates a draft attempt with a frozen configuration snapshot', async () => {
    const { client, tables } = createFakeClient({
      papers: [PAPER_ROW],
      examination_configurations: [CONFIGURATION_ROW],
    });
    const result = await createAttempt(client, 'user-1', 'paper-1');
    expect(result.error).toBeNull();
    expect(result.data?.status).toBe('draft');
    expect(result.data?.userId).toBe('user-1');
    expect(result.data?.timeLimitSeconds).toBe(7200);
    expect(result.data?.configurationSnapshot).toMatchObject({
      versionLabel: 'fixture-v1',
      durationMinutes: 120,
      negativeMarksPerWrongAnswer: 0.25,
    });
    expect(tables.examination_attempts).toHaveLength(1);
  });

  it('builds a snapshot that keeps the negative-marking value', () => {
    const snapshot = buildConfigurationSnapshot(
      makeConfiguration({ negativeMarksPerWrongAnswer: 0.33 }),
      '2026-12-12T00:00:00.000Z',
    );
    expect(snapshot.negativeMarksPerWrongAnswer).toBe(0.33);
    expect(snapshot.capturedAt).toBe('2026-12-12T00:00:00.000Z');
  });

  it('hides another user attempt as not found', async () => {
    const { client } = createFakeClient({
      examination_attempts: [attemptRow({ user_id: 'someone-else' })],
    });
    const result = await loadAttempt(client, 'user-1', 'attempt-1');
    expect(result.error?.code).toBe('not_found');
  });

  it('loads its own attempt with answer rows', async () => {
    const { client } = createFakeClient({ examination_attempts: [attemptRow()] });
    const result = await loadAttempt(client, 'user-1', 'attempt-1');
    expect(result.data?.attempt.id).toBe('attempt-1');
    expect(result.data?.questions).toEqual([]);
  });

  it('starts a draft attempt and keeps the start time set at insert', async () => {
    // startedAt is written at INSERT (the immutability trigger freezes it
    // afterwards), so a draft created by createAttempt already carries it and
    // startAttempt must not overwrite it.
    const { client } = createFakeClient({
      examination_attempts: [attemptRow({ started_at: '2026-12-12T00:30:00.000Z' })],
    });
    const result = await startAttempt(client, 'user-1', 'attempt-1');
    expect(result.data?.status).toBe('in_progress');
    expect(result.data?.startedAt).toBe('2026-12-12T00:30:00.000Z');
  });

  it('refuses to start an already submitted attempt', async () => {
    const { client } = createFakeClient({
      examination_attempts: [attemptRow({ status: 'submitted', submitted_at: '2026-12-12T01:00:00Z' })],
    });
    const result = await startAttempt(client, 'user-1', 'attempt-1');
    expect(result.error?.code).toBe('conflict');
  });

  it('saves answers on a running attempt', async () => {
    const { client, tables } = createFakeClient({
      examination_attempts: [attemptRow({ status: 'in_progress', started_at: '2026-12-12T00:00:00Z' })],
    });
    const result = await saveAnswers(client, 'user-1', 'attempt-1', [
      {
        questionReference: 'dev-question-1',
        position: 1,
        questionType: 'mcq_single',
        optionCount: 4,
        selectedOptions: ['a'],
        markedForReview: false,
      },
    ]);
    expect(result.error).toBeNull();
    const saved = tables.examination_attempt_questions ?? [];
    expect(saved).toHaveLength(1);
    expect(saved[0]?.is_answered).toBe(true);
  });

  it('refuses duplicate positions and references', async () => {
    const { client } = createFakeClient({
      examination_attempts: [attemptRow({ status: 'in_progress' })],
    });
    const duplicatePosition = await saveAnswers(client, 'user-1', 'attempt-1', [
      { questionReference: 'q1', position: 1, questionType: 'mcq_single', optionCount: 4, selectedOptions: ['a'], markedForReview: false },
      { questionReference: 'q2', position: 1, questionType: 'mcq_single', optionCount: 4, selectedOptions: [], markedForReview: false },
    ]);
    expect(duplicatePosition.error?.code).toBe('invalid_input');

    const duplicateReference = await saveAnswers(client, 'user-1', 'attempt-1', [
      { questionReference: 'q1', position: 1, questionType: 'mcq_single', optionCount: 4, selectedOptions: [], markedForReview: false },
      { questionReference: 'q1', position: 2, questionType: 'mcq_single', optionCount: 4, selectedOptions: [], markedForReview: false },
    ]);
    expect(duplicateReference.error?.code).toBe('invalid_input');
  });

  it('refuses answer changes after submission', async () => {
    const { client } = createFakeClient({
      examination_attempts: [
        attemptRow({ status: 'submitted', submitted_at: '2026-12-12T01:00:00Z' }),
      ],
    });
    const result = await saveAnswers(client, 'user-1', 'attempt-1', [
      { questionReference: 'q1', position: 1, questionType: 'mcq_single', optionCount: 4, selectedOptions: ['a'], markedForReview: false },
    ]);
    expect(result.error?.code).toBe('conflict');
  });

  it('submits a running attempt once and refuses a second submit', async () => {
    const { client } = createFakeClient({
      examination_attempts: [attemptRow({ status: 'in_progress', started_at: '2026-12-12T00:00:00Z' })],
    });
    const first = await submitAttempt(client, 'user-1', 'attempt-1');
    expect(first.data?.status).toBe('submitted');
    expect(first.data?.submittedAt).toBeTruthy();

    const second = await submitAttempt(client, 'user-1', 'attempt-1');
    expect(second.error?.code).toBe('conflict');
  });

  it('refuses to submit a draft attempt that never started', async () => {
    const { client } = createFakeClient({ examination_attempts: [attemptRow()] });
    const result = await submitAttempt(client, 'user-1', 'attempt-1');
    expect(result.error?.code).toBe('conflict');
  });

  it('evaluates a submitted attempt and refuses to evaluate it twice', async () => {
    const { client } = createFakeClient({
      examination_attempts: [
        attemptRow({
          status: 'submitted',
          started_at: '2026-12-12T00:00:00Z',
          submitted_at: '2026-12-12T01:00:00Z',
        }),
      ],
    });
    const first = await evaluateAttempt(client, 'user-1', 'attempt-1', {
      score: 12.5,
      maxScore: 20,
      resultReference: 'result-1',
    });
    expect(first.data?.status).toBe('evaluated');
    expect(first.data?.score).toBe(12.5);

    const second = await evaluateAttempt(client, 'user-1', 'attempt-1', {
      score: 20,
      maxScore: 20,
      resultReference: 'result-2',
    });
    expect(second.error?.code).toBe('conflict');
  });

  it('refuses an evaluation without a finite score', async () => {
    const { client } = createFakeClient({
      examination_attempts: [attemptRow({ status: 'submitted', submitted_at: '2026-12-12T01:00:00Z' })],
    });
    const result = await evaluateAttempt(client, 'user-1', 'attempt-1', {
      score: Number.NaN,
      maxScore: 20,
      resultReference: null,
    });
    expect(result.error?.code).toBe('invalid_input');
  });
});
