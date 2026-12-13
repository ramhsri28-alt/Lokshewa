import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import type { ExaminationConfiguration } from '../../shared/types/examination';
import type {
  PracticeAttempt,
  PracticeAttemptQuestion,
  PracticeAttemptView,
  PracticeResultRow,
  PracticeResultView,
  PracticeRules,
  Question,
  QuestionSource,
} from '../../shared/types/question-bank';
import type { PracticeAnswerInput, StartPracticeInput } from '../../shared/schemas/question-bank';
import { getActiveConfiguration, listConfigurations, listPapers } from '../../services/database/examination-repository';
import {
  listOptionsForQuestions,
  listQuestionVersions,
  listQuestions,
  listSourcesForQuestions,
} from '../../services/database/questions-repository';
import {
  getPracticeAttemptForUser,
  gradeAttempt,
  insertAttemptQuestions,
  insertPracticeAttempt,
  insertPracticeResults,
  listAttemptQuestions,
  listPracticeAttemptsForUser,
  listPracticeResults,
  listVersionExplanations,
  saveAttemptAnswer,
  checkPracticeAnswer,
  updatePracticeAttempt,
} from '../../services/database/practice-repository';
import { evaluateResponse, hasPassed } from '../examination/scoring';
import {
  availabilityByScope,
  orderOptions,
  selectQuestions,
  type SelectableQuestion,
} from './selection';
import {
  canShowImmediateFeedback,
  deadlineOf,
  examSimulationReadiness,
  isAttemptOverdue,
  resolvePracticeRules,
  rulesFromSnapshot,
  summarizePractice,
  type PracticeStartConfig,
} from './practice';

/**
 * Practice orchestration.
 *
 * Practice reuses the existing attempt table, attempt lifecycle and scoring. The
 * answer key is never selected for a response: checking is a function call that
 * returns correctness only, and grading happens after submission.
 */

function fail<T>(code: ApiError['code'], message: string): ApiResult<T> {
  return { data: null, error: { code, message } };
}

export interface PracticeDeps {
  now?: () => Date;
  seed?: () => string;
}

function nowOf(deps: PracticeDeps): Date {
  return deps.now?.() ?? new Date();
}

function seedOf(deps: PracticeDeps): string {
  return deps.seed?.() ?? crypto.randomUUID();
}

async function loadPaper(
  client: SupabaseClient,
  paperId: string,
): Promise<ApiResult<{ id: string; code: string; name: string }>> {
  const papers = await listPapers(client);
  if (papers.error) return { data: null, error: papers.error };
  const paper = papers.data?.find((row) => row.id === paperId);
  if (!paper) return fail('not_found', 'That paper does not exist.');
  return { data: { id: paper.id, code: paper.code, name: paper.name }, error: null };
}

function selectableOf(questions: readonly Question[]): SelectableQuestion[] {
  return questions.map((question) => ({
    id: question.id,
    paperId: question.paperId,
    subjectId: question.subjectId,
    chapterId: question.chapterId,
    topicId: question.topicId,
    sourceDocumentId: question.sourceDocumentId,
    sourceChapterId: question.sourceChapterId,
    difficulty: question.difficulty,
    status: question.status,
    duplicateKey: question.duplicateKey,
  }));
}

function rulesSnapshot(rules: PracticeRules, seed: string, capturedAt: string): Record<string, unknown> {
  return {
    mode: rules.mode,
    paperId: rules.paperId,
    questionCount: rules.questionCount,
    marksPerQuestion: rules.marksPerQuestion,
    negativeMarksPerWrongAnswer: rules.negativeMarksPerWrongAnswer,
    durationSeconds: rules.durationSeconds,
    randomizeQuestions: rules.randomizeQuestions,
    randomizeOptions: rules.randomizeOptions,
    immediateFeedback: rules.immediateFeedback,
    scope: rules.scope,
    rulesSource: rules.rulesSource,
    passingMarks: rules.passingMarks,
    seed,
    capturedAt,
  };
}

// ---- Start ----------------------------------------------------------------

/** Narrow the request into the rules input. A simulation has no personal setting. */
function startConfigOf(input: StartPracticeInput): PracticeStartConfig {
  if (input.mode === 'exam_simulation') {
    return { mode: 'exam_simulation', paperId: input.paperId };
  }
  if (input.mode === 'subject_test') {
    return {
      mode: 'subject_test',
      paperId: input.paperId,
      count: input.count ?? 10,
      randomizeQuestions: input.randomizeQuestions,
      randomizeOptions: input.randomizeOptions,
      marksPerQuestion: input.marksPerQuestion ?? 1,
      negativeMarks: input.negativeMarks ?? 0,
      timeLimitMinutes: input.timeLimitMinutes,
      subjectId: input.subjectId,
    };
  }
  return {
    mode: 'topic_practice',
    paperId: input.paperId,
    count: input.count ?? 10,
    randomizeQuestions: input.randomizeQuestions,
    randomizeOptions: input.randomizeOptions,
    marksPerQuestion: input.marksPerQuestion ?? 1,
    negativeMarks: input.negativeMarks ?? 0,
    subjectId: input.subjectId,
    chapterId: input.chapterId,
    topicId: input.topicId,
    documentId: input.documentId,
  };
}

export async function startPractice(
  client: SupabaseClient,
  userId: string,
  input: StartPracticeInput,
  deps: PracticeDeps = {},
): Promise<ApiResult<PracticeAttemptView>> {
  const paper = await loadPaper(client, input.paperId);
  if (paper.error) return { data: null, error: paper.error };

  let configuration: ExaminationConfiguration | null = null;
  if (input.mode === 'exam_simulation') {
    const active = await getActiveConfiguration(client, input.paperId);
    if (active.error) return { data: null, error: active.error };
    configuration = active.data;
  }

  const rulesResult = resolvePracticeRules(startConfigOf(input), configuration);
  if (!rulesResult.ok) return fail(rulesResult.code, rulesResult.message);
  const rules = rulesResult.rules;

  const questions = await listQuestions(client, userId);
  if (questions.error) return { data: null, error: questions.error };

  const seed = seedOf(deps);
  const selection = selectQuestions({
    candidates: selectableOf(questions.data ?? []),
    scope: {
      paperId: rules.paperId,
      subjectId: rules.scope.subjectId,
      chapterId: rules.scope.chapterId,
      topicId: rules.scope.topicId,
      documentId: rules.scope.documentId,
    },
    count: rules.questionCount,
    randomize: rules.randomizeQuestions,
    seed,
  });

  if (selection.questions.length === 0) {
    return fail(
      'conflict',
      'No approved question matches this selection. Approve a question first, or widen the scope.',
    );
  }

  const selectedIds = selection.questions.map((question) => question.id);
  const options = await listOptionsForQuestions(client, selectedIds);
  if (options.error) return { data: null, error: options.error };

  const byId = new Map((questions.data ?? []).map((question) => [question.id, question]));
  const frozenQuestions: {
    question: Question;
    versionId: string;
    versionNumber: number;
    snapshot: { stem: string; difficulty: string; options: { position: number; text: string }[] };
  }[] = [];

  for (const selected of selection.questions) {
    const question = byId.get(selected.id);
    if (!question) continue;
    const questionOptions = options.data?.[question.id] ?? [];
    if (questionOptions.length < 2) continue;

    const versions = await listQuestionVersions(client, question.id);
    if (versions.error) return { data: null, error: versions.error };
    const version = versions.data?.find((row) => row.versionNumber === question.currentVersion);
    if (!version) continue;

    const ordered = orderOptions(
      questionOptions.map((option) => ({ position: option.position, text: option.text })),
      rules.randomizeOptions,
      `${seed}:${question.id}`,
    );

    frozenQuestions.push({
      question,
      versionId: version.id,
      versionNumber: version.versionNumber,
      snapshot: {
        stem: question.stem,
        difficulty: question.difficulty,
        // `position` is the original option number, so grading always matches.
        options: ordered,
      },
    });
  }

  if (frozenQuestions.length === 0) {
    return fail('conflict', 'No selected question has a usable version yet.');
  }

  const startedAt = nowOf(deps);
  const actualRules: PracticeRules = { ...rules, questionCount: frozenQuestions.length };

  const attempt = await insertPracticeAttempt(client, {
    userId,
    paperId: input.paperId,
    configurationId: configuration?.id ?? null,
    mode: rules.mode,
    snapshot: rulesSnapshot(actualRules, seed, startedAt.toISOString()),
    timeLimitSeconds: actualRules.durationSeconds,
    // Set at insert: the database freezes started_at on the immutability trigger,
    // so the later draft -> in_progress update cannot supply it (23514).
    startedAt: startedAt.toISOString(),
  });
  if (attempt.error) return { data: null, error: attempt.error };

  const questionsSaved = await insertAttemptQuestions(
    client,
    attempt.data.id,
    frozenQuestions.map((frozen, index) => ({
      questionReference: frozen.question.id,
      questionId: frozen.question.id,
      questionVersionId: frozen.versionId,
      questionVersionNumber: frozen.versionNumber,
      position: index + 1,
      questionType: frozen.question.questionType,
      optionCount: frozen.snapshot.options.length,
      snapshot: frozen.snapshot,
    })),
  );
  if (questionsSaved.error) return { data: null, error: questionsSaved.error };

  const started = await updatePracticeAttempt(client, userId, attempt.data.id, {
    status: 'in_progress',
  });
  if (started.error) return { data: null, error: started.error };

  const rows = await listAttemptQuestions(client, started.data.id);
  if (rows.error) return { data: null, error: rows.error };

  return {
    data: {
      attempt: started.data,
      rules: actualRules,
      questions: rows.data ?? [],
      feedback: {},
      expiresAt: deadlineOf(started.data),
    },
    error: null,
  };
}

// ---- Load ----------------------------------------------------------------

async function loadAttemptBundle(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<{ attempt: PracticeAttempt; rules: PracticeRules; questions: PracticeAttemptQuestion[] }>> {
  const attempt = await getPracticeAttemptForUser(client, userId, attemptId);
  if (attempt.error) return { data: null, error: attempt.error };
  if (!attempt.data) return fail('not_found', 'That attempt was not found.');

  const rules = rulesFromSnapshot(attempt.data.configurationSnapshot);
  if (!rules) {
    return fail('server_error', 'This attempt has no frozen practice rules.');
  }

  const questions = await listAttemptQuestions(client, attempt.data.id);
  if (questions.error) return { data: null, error: questions.error };

  return { data: { attempt: attempt.data, rules, questions: questions.data ?? [] }, error: null };
}

export async function loadPracticeAttempt(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<PracticeAttemptView>> {
  const bundle = await loadAttemptBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, rules, questions } = bundle.data!;

  return {
    data: {
      attempt,
      rules,
      questions,
      feedback: {},
      expiresAt: deadlineOf(attempt),
    },
    error: null,
  };
}

// ---- Answering -----------------------------------------------------------

export async function savePracticeAnswers(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  answers: readonly PracticeAnswerInput[],
  deps: PracticeDeps = {},
): Promise<ApiResult<PracticeAttemptQuestion[]>> {
  const bundle = await loadAttemptBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, questions } = bundle.data!;

  if (attempt.status !== 'in_progress' && attempt.status !== 'draft') {
    return fail('conflict', 'A submitted attempt is read-only.');
  }
  if (isAttemptOverdue(attempt, nowOf(deps))) {
    return fail(
      'conflict',
      'The time limit has passed. Submit the attempt to see the result.',
    );
  }

  const known = new Map(questions.map((question) => [question.questionReference, question]));
  for (const answer of answers) {
    const question = known.get(answer.questionReference);
    if (!question) return fail('invalid_input', 'That question is not part of this attempt.');
    if (question.position !== answer.position) {
      return fail('invalid_input', 'The question position does not match the attempt.');
    }
    if (answer.selectedOptions.length > 1) {
      return fail('invalid_input', 'A single-answer question takes one option.');
    }
    if (
      answer.selectedOptions.some(
        (selected) => !question.snapshot.options.some((option) => String(option.position) === selected),
      )
    ) {
      return fail('invalid_input', 'A selected option is not part of that question.');
    }
  }

  for (const answer of answers) {
    const saved = await saveAttemptAnswer(client, attemptId, {
      questionReference: answer.questionReference,
      position: answer.position,
      selectedOptions: answer.selectedOptions,
      markedForReview: answer.markedForReview,
    });
    if (saved.error) return { data: null, error: saved.error };
  }

  const refreshed = await listAttemptQuestions(client, attemptId);
  if (refreshed.error) return { data: null, error: refreshed.error };
  return { data: refreshed.data ?? [], error: null };
}

/**
 * Topic practice only: check one answer and return the explanation.
 * Another mode refuses, so no key leaves the server during a test.
 */
export async function checkAnswer(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  questionReference: string,
): Promise<ApiResult<{
  answered: boolean;
  isCorrect: boolean;
  correctPositions: number[];
  explanation: string | null;
}>> {
  const bundle = await loadAttemptBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, questions } = bundle.data!;

  if (!canShowImmediateFeedback(attempt.mode, attempt.status)) {
    return fail('conflict', 'This mode shows answers only after submission.');
  }

  const question = questions.find((row) => row.questionReference === questionReference);
  if (!question) return fail('not_found', 'That question is not part of this attempt.');
  if (!question.isAnswered) {
    return fail('conflict', 'Answer the question first.');
  }

  const checked = await checkPracticeAnswer(client, attemptId, questionReference);
  if (checked.error) return { data: null, error: checked.error };

  let explanation: string | null = null;
  if (question.questionVersionId) {
    const versions = await listVersionExplanations(client, [question.questionVersionId]);
    if (versions.error) return { data: null, error: versions.error };
    explanation = versions.data?.[question.questionVersionId]?.explanation ?? null;
  }

  return {
    data: {
      answered: checked.data.answered,
      isCorrect: checked.data.isCorrect,
      correctPositions: checked.data.correctPositions,
      explanation,
    },
    error: null,
  };
}

// ---- Submit and result ---------------------------------------------------

export async function submitPractice(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
  deps: PracticeDeps = {},
): Promise<ApiResult<PracticeResultView>> {
  const bundle = await loadAttemptBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, rules, questions } = bundle.data!;

  if (attempt.status === 'evaluated') {
    return loadPracticeResult(client, userId, attemptId);
  }
  if (attempt.status !== 'submitted') {
    const submitted = await updatePracticeAttempt(client, userId, attemptId, {
      status: 'submitted',
      submittedAt: nowOf(deps).toISOString(),
    });
    if (submitted.error) return { data: null, error: submitted.error };
  }

  const graded = await gradeAttempt(client, attemptId);
  if (graded.error) return { data: null, error: graded.error };

  const gradedByReference = new Map(
    (graded.data ?? []).map((row) => [row.questionReference, row]),
  );

  const existing = await listPracticeResults(client, attemptId);
  if (existing.error) return { data: null, error: existing.error };
  const have = new Set((existing.data ?? []).map((row) => row.questionReference));

  const missing: {
    questionReference: string;
    questionId: string | null;
    questionVersionId: string | null;
    answered: boolean;
    isCorrect: boolean;
    selectedOptions: string[];
    correctPositions: number[];
    awardedMarks: number;
  }[] = [];

  for (const question of questions) {
    if (have.has(question.questionReference)) continue;
    const row = gradedByReference.get(question.questionReference);
    const answered = row?.answered ?? false;
    const isCorrect = row?.isCorrect ?? false;
    missing.push({
      questionReference: question.questionReference,
      questionId: question.questionId,
      questionVersionId: question.questionVersionId,
      answered,
      isCorrect,
      selectedOptions: question.selectedOptions ?? [],
      correctPositions: row?.correctPositions ?? [],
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

  const results = await listPracticeResults(client, attemptId);
  if (results.error) return { data: null, error: results.error };
  const summary = summarizePractice(rules, results.data ?? []);
  const totalPenalty = (results.data ?? []).reduce(
    (total, row) => (row.answered && !row.isCorrect ? total + rules.negativeMarksPerWrongAnswer : total),
    0,
  );
  const finishedAt = nowOf(deps);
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

  return loadPracticeResult(client, userId, attemptId);
}

export async function loadPracticeResult(
  client: SupabaseClient,
  userId: string,
  attemptId: string,
): Promise<ApiResult<PracticeResultView>> {
  const bundle = await loadAttemptBundle(client, userId, attemptId);
  if (bundle.error) return { data: null, error: bundle.error };
  const { attempt, rules, questions } = bundle.data!;

  if (attempt.status !== 'submitted' && attempt.status !== 'evaluated') {
    return fail('conflict', 'Submit the attempt before opening the result.');
  }

  const results = await listPracticeResults(client, attemptId);
  if (results.error) return { data: null, error: results.error };
  const rows: PracticeResultRow[] = results.data ?? [];

  const versionIds = questions
    .map((question) => question.questionVersionId)
    .filter((id): id is string => id !== null);
  const versions = await listVersionExplanations(client, versionIds);
  if (versions.error) return { data: null, error: versions.error };

  const questionIds = questions
    .map((question) => question.questionId)
    .filter((id): id is string => id !== null);
  const sources = await listSourcesForQuestions(client, questionIds);
  if (sources.error) return { data: null, error: sources.error };

  const explanations: Record<string, string | null> = {};
  const sourceMap: Record<string, QuestionSource[]> = {};
  for (const question of questions) {
    explanations[question.questionReference] =
      question.questionVersionId
        ? versions.data?.[question.questionVersionId]?.explanation ?? null
        : null;
    sourceMap[question.questionReference] = question.questionId
      ? sources.data?.[question.questionId] ?? []
      : [];
  }

  const summary = summarizePractice(rules, rows);

  return {
    data: {
      attempt,
      rules,
      score: {
        score: attempt.score ?? summary.score,
        maxScore: attempt.maxScore ?? summary.maxScore,
        correct: attempt.correctCount || summary.correct,
        wrong: attempt.wrongCount || summary.wrong,
        unanswered: attempt.unansweredCount || summary.unanswered,
        isNegative: (attempt.score ?? summary.score) < 0,
        passingMarks: rules.passingMarks,
        passed: hasPassed(attempt.score ?? summary.score, rules.passingMarks),
      },
      rows,
      questions,
      explanations,
      sources: sourceMap,
    },
    error: null,
  };
}

// ---- Overview ------------------------------------------------------------

export interface PracticeOverview {
  attempts: PracticeAttempt[];
  papers: {
    id: string;
    code: string;
    name: string;
    approvedQuestions: number;
    simulationReady: boolean;
    reason: string;
    configurationStatus: ExaminationConfiguration['status'] | null;
  }[];
  availability: ReturnType<typeof availabilityByScope>;
}

export async function practiceOverview(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<PracticeOverview>> {
  const [attempts, papers, questions, configurations] = await Promise.all([
    listPracticeAttemptsForUser(client, userId),
    listPapers(client),
    listQuestions(client, userId),
    listConfigurations(client),
  ]);
  const firstError =
    attempts.error ?? papers.error ?? questions.error ?? configurations.error;
  if (firstError) return { data: null, error: firstError };

  const selectable = selectableOf(questions.data ?? []);
  const counts = availabilityByScope(selectable);

  const paperRows = (papers.data ?? [])
    .filter((paper) => paper.status !== 'reserved' || (counts.paper[paper.id] ?? 0) > 0)
    .map((paper) => {
      const configuration =
        (configurations.data ?? [])
          .filter((row) => row.paperId === paper.id)
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0] ?? null;
      const readiness = examSimulationReadiness(configuration);
      return {
        id: paper.id,
        code: paper.code,
        name: paper.name,
        approvedQuestions: counts.paper[paper.id] ?? 0,
        simulationReady: readiness.ready,
        reason: readiness.reason,
        configurationStatus: configuration?.status ?? null,
      };
    });

  return {
    data: {
      attempts: (attempts.data ?? []).slice(0, 20),
      papers: paperRows,
      availability: counts,
    },
    error: null,
  };
}

