import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiError, ApiResult } from '../../shared/types/api';
import {
  QUESTION_LIMITS,
  QUESTION_STATUSES,
} from '../../shared/constants/question-bank';
import type {
  Question,
  QuestionDetail,
  QuestionDifficulty,
  QuestionMappingStatus,
  QuestionSource,
  QuestionStats,
  QuestionStatus,
} from '../../shared/types/question-bank';
import type {
  CreateQuestionInput,
  GenerateQuestionsInput,
  QuestionFilterInput,
  UpdateQuestionInput,
} from '../../shared/schemas/question-bank';
import {
  getDocumentForUser,
  getChapterForUser,
  getPage,
  listPages,
} from '../../services/database/documents-repository';
import { listPapers } from '../../services/database/examination-repository';
import {
  createQuestionVersion,
  deleteQuestionRow,
  getQuestionForUser,
  getQuestionKey,
  insertQuestion,
  insertQuestionReview,
  listOptions,
  listOptionsForQuestions,
  listQuestionReviews,
  listQuestions,
  listQuestionSources,
  listQuestionTags,
  listQuestionVersions,
  listSourcesForQuestions,
  listTagsForQuestions,
  replaceOptions,
  replaceQuestionSources,
  replaceQuestionTags,
  updateQuestionRow,
} from '../../services/database/questions-repository';
import { duplicateKey, findDuplicates, highestSimilarity } from './duplicates';
import {
  canTransitionQuestion,
  isQuestionEditable,
  normaliseOptions,
  statusAfterEdit,
  validateQuestionDraft,
} from './questions';
import type { DuplicateCandidate } from './duplicates';
import type { ValidationOutcome } from './validation';
import { validateQuestionSignals } from './validation';
import {
  createQuestionGenerationProvider,
  reviewGeneratedCandidates,
  type GenerationReview,
  type QuestionGenerationProvider,
} from './generation';

/**
 * Question orchestration.
 *
 * Ownership is checked here and again by row-level security. The answer key is
 * read through an owner-checked function, never from a readable column.
 */

function fail<T>(code: ApiError['code'], message: string): ApiResult<T> {
  return { data: null, error: { code, message } };
}

function excerptOf(text: string, max = QUESTION_LIMITS.excerptMaxLength): string | null {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return null;
  return cleaned.length <= max ? cleaned : `${cleaned.slice(0, max - 1)}…`;
}

interface PreparedSource {
  documentId: string | null;
  documentChapterId: string | null;
  pageNumber: number | null;
  pageEnd: number | null;
  excerpt: string | null;
  sourceType: QuestionSource['sourceType'];
  verificationStatus: QuestionSource['verificationStatus'];
}

/**
 * Resolve each source against the real document: fill the excerpt from the page
 * text, and record that the original file is gone when it is.
 */
async function prepareSources(
  client: SupabaseClient,
  userId: string,
  sources: readonly {
    documentId: string | null;
    documentChapterId: string | null;
    pageNumber: number | null;
    pageEnd: number | null;
    excerpt: string | null;
    sourceType: QuestionSource['sourceType'];
  }[],
): Promise<ApiResult<PreparedSource[]>> {
  const prepared: PreparedSource[] = [];

  for (const source of sources) {
    let verificationStatus: QuestionSource['verificationStatus'] =
      source.sourceType === 'document' ? 'unverified' : 'not_applicable';
    let excerpt = source.excerpt;

    if (source.documentId) {
      const document = await getDocumentForUser(client, userId, source.documentId);
      if (document.error) return { data: null, error: document.error };
      const documentRow = document.data;
      if (!documentRow) return fail('not_found', 'That source document was not found.');
      if (documentRow.originalDeletedAt) {
        verificationStatus = 'original_deleted';
      }
      if (source.pageNumber !== null && excerpt === null) {
        const page = await getPage(client, documentRow.id, source.pageNumber);
        if (page.error) return { data: null, error: page.error };
        if (!page.data) {
          return fail(
            'invalid_input',
            `Page ${source.pageNumber} does not exist in the source document.`,
          );
        }
        excerpt = excerptOf(page.data.textContent);
      }
    }

    prepared.push({
      documentId: source.documentId,
      documentChapterId: source.documentChapterId,
      pageNumber: source.pageNumber,
      pageEnd: source.pageEnd,
      excerpt,
      sourceType: source.sourceType,
      verificationStatus,
    });
  }

  return { data: prepared, error: null };
}

async function assertPaperExists(
  client: SupabaseClient,
  paperId: string,
): Promise<ApiResult<null>> {
  const papers = await listPapers(client);
  if (papers.error) return { data: null, error: papers.error };
  if (!papers.data?.some((paper) => paper.id === paperId)) {
    return fail('not_found', 'That paper does not exist.');
  }
  return { data: null, error: null };
}

async function assertChapterOwned(
  client: SupabaseClient,
  userId: string,
  chapterId: string | null,
): Promise<ApiResult<null>> {
  if (!chapterId) return { data: null, error: null };
  const chapter = await getChapterForUser(client, userId, chapterId);
  if (chapter.error) return { data: null, error: chapter.error };
  if (!chapter.data) return fail('not_found', 'That document chapter was not found.');
  return { data: null, error: null };
}

async function loadDetail(
  client: SupabaseClient,
  userId: string,
  question: Question,
): Promise<ApiResult<QuestionDetail>> {
  const [options, key, sources, tags, versions, reviews] = await Promise.all([
    listOptions(client, question.id),
    getQuestionKey(client, question.id),
    listQuestionSources(client, question.id),
    listQuestionTags(client, question.id),
    listQuestionVersions(client, question.id),
    listQuestionReviews(client, question.id),
  ]);

  const firstError =
    options.error ?? key.error ?? sources.error ?? tags.error ?? versions.error ?? reviews.error;
  if (firstError) return { data: null, error: firstError };

  let documentTitle: string | null = null;
  let pageVerificationPossible = false;
  if (question.sourceDocumentId) {
    const document = await getDocumentForUser(client, userId, question.sourceDocumentId);
    if (document.error) return { data: null, error: document.error };
    documentTitle = document.data?.title ?? null;
    pageVerificationPossible = document.data?.originalDeletedAt === null;
  }

  const correctPositions = key.data ?? [];
  return {
    data: {
      question,
      options: (options.data ?? []).map((option) => ({
        ...option,
        isCorrect: correctPositions.includes(option.position),
      })),
      sources: sources.data ?? [],
      tags: tags.data ?? [],
      versions: versions.data ?? [],
      reviews: reviews.data ?? [],
      correctPositions,
      documentTitle,
      pageVerificationPossible,
    },
    error: null,
  };
}

/** The stored version snapshot keeps the current wording and the answer key. */
async function writeVersion(
  client: SupabaseClient,
  question: Question,
  values: {
    stem: string;
    explanation: string | null;
    difficulty: QuestionDifficulty;
    options: { position: number; text: string }[];
    correctPositions: number[];
    changeNote: string | null;
  },
): Promise<ApiResult<number>> {
  return createQuestionVersion(client, {
    questionId: question.id,
    stem: values.stem,
    explanation: values.explanation,
    difficulty: values.difficulty,
    optionsSnapshot: values.options,
    correctPositions: values.correctPositions,
    changeNote: values.changeNote,
  });
}

async function insertReview(
  client: SupabaseClient,
  userId: string,
  questionId: string,
  action: Parameters<typeof insertQuestionReview>[1]['action'],
  reason: string | null,
  validationSummary: Record<string, unknown> = {},
): Promise<void> {
  await insertQuestionReview(client, {
    questionId,
    reviewerId: userId,
    action,
    reason,
    validationSummary,
  });
}

// ---- Create and edit ------------------------------------------------------

export async function createQuestion(
  client: SupabaseClient,
  userId: string,
  input: CreateQuestionInput,
): Promise<ApiResult<QuestionDetail>> {
  const options = normaliseOptions(input.options);
  const issues = validateQuestionDraft({
    questionType: input.questionType,
    stem: input.stem,
    options: input.options,
    correctPositions: input.correctPositions,
    explanation: input.explanation,
    difficulty: input.difficulty,
  });
  if (issues.length > 0) return fail('invalid_input', issues[0]!.message);

  const paper = await assertPaperExists(client, input.paperId);
  if (paper.error) return { data: null, error: paper.error };

  const chapter = await assertChapterOwned(client, userId, input.sourceChapterId);
  if (chapter.error) return { data: null, error: chapter.error };

  const existing = await listQuestions(client, userId);
  if (existing.error) return { data: null, error: existing.error };
  const candidates = (existing.data ?? []).map((question) => ({
    id: question.id,
    stem: question.stem,
    status: question.status,
  }));
  const duplicates = findDuplicates({ stem: input.stem }, candidates);
  if (duplicates.exact) {
    return fail(
      'conflict',
      'A question with the same wording already exists. Edit that question instead.',
    );
  }

  const sources = await prepareSources(client, userId, input.sources);
  if (sources.error) return { data: null, error: sources.error };

  const key = duplicateKey(input.stem);
  if (key.length < 5) return fail('invalid_input', 'The question text is too short.');

  const inserted = await insertQuestion(client, {
    userId,
    paperId: input.paperId,
    subjectId: input.subjectId,
    chapterId: input.chapterId,
    topicId: input.topicId,
    sourceDocumentId: input.sourceDocumentId ?? sources.data?.[0]?.documentId ?? null,
    sourceChapterId: input.sourceChapterId ?? sources.data?.[0]?.documentChapterId ?? null,
    questionType: input.questionType,
    stem: input.stem,
    explanation: input.explanation,
    difficulty: input.difficulty,
    status: 'draft',
    origin: 'manual',
    duplicateKey: key,
    syllabusMappingStatus: input.syllabusMappingStatus,
  });
  if (inserted.error) return { data: null, error: inserted.error };

  const question = inserted.data;

  const savedOptions = await replaceOptions(client, question.id, options);
  if (savedOptions.error) {
    await deleteQuestionRow(client, userId, question.id);
    return { data: null, error: savedOptions.error };
  }

  const version = await writeVersion(client, question, {
    stem: question.stem,
    explanation: question.explanation,
    difficulty: question.difficulty,
    options,
    correctPositions: [...input.correctPositions],
    changeNote: 'Initial version.',
  });
  if (version.error) {
    await deleteQuestionRow(client, userId, question.id);
    return { data: null, error: version.error };
  }

  if (sources.data && sources.data.length > 0) {
    const savedSources = await replaceQuestionSources(client, question.id, sources.data);
    if (savedSources.error) return { data: null, error: savedSources.error };
  }
  if (input.tags.length > 0) {
    const savedTags = await replaceQuestionTags(client, question.id, input.tags);
    if (savedTags.error) return { data: null, error: savedTags.error };
  }

  return loadDetail(client, userId, question);
}

export async function updateQuestion(
  client: SupabaseClient,
  userId: string,
  questionId: string,
  patch: UpdateQuestionInput,
): Promise<ApiResult<QuestionDetail>> {
  const current = await getQuestionForUser(client, userId, questionId);
  if (current.error) return { data: null, error: current.error };
  const question = current.data;
  if (!question) return fail('not_found', 'That question was not found.');
  if (!isQuestionEditable(question.status)) {
    return fail('conflict', 'An archived question cannot be edited. Restore it first.');
  }

  const currentOptions = await listOptions(client, questionId);
  if (currentOptions.error) return { data: null, error: currentOptions.error };
  const currentKey = await getQuestionKey(client, questionId);
  if (currentKey.error) return { data: null, error: currentKey.error };

  const nextStem = patch.stem ?? question.stem;
  const nextExplanation =
    patch.explanation !== undefined ? patch.explanation : question.explanation;
  const nextDifficulty = patch.difficulty ?? question.difficulty;
  const nextOptions =
    patch.options !== undefined
      ? normaliseOptions(patch.options)
      : (currentOptions.data ?? []).map((option) => ({ position: option.position, text: option.text }));
  const nextCorrect =
    patch.correctPositions !== undefined ? [...patch.correctPositions] : (currentKey.data ?? []);

  const issues = validateQuestionDraft({
    questionType: question.questionType,
    stem: nextStem,
    options: nextOptions,
    correctPositions: nextCorrect,
    explanation: nextExplanation,
    difficulty: nextDifficulty,
  });
  if (issues.length > 0) return fail('invalid_input', issues[0]!.message);

  if (patch.paperId) {
    const paper = await assertPaperExists(client, patch.paperId);
    if (paper.error) return { data: null, error: paper.error };
  }

  const contentChanged =
    nextStem !== question.stem ||
    nextExplanation !== question.explanation ||
    nextDifficulty !== question.difficulty ||
    patch.options !== undefined ||
    patch.correctPositions !== undefined;

  const nextKeyText = duplicateKey(nextStem);
  if (nextKeyText !== question.duplicateKey) {
    const existing = await listQuestions(client, userId);
    if (existing.error) return { data: null, error: existing.error };
    const clash = (existing.data ?? []).find(
      (row) =>
        row.id !== question.id &&
        row.status !== 'archived' &&
        row.duplicateKey === nextKeyText,
    );
    if (clash) {
      return fail('conflict', 'Another live question has the same wording.');
    }
  }

  if (contentChanged) {
    if (patch.options !== undefined) {
      const savedOptions = await replaceOptions(client, questionId, nextOptions);
      if (savedOptions.error) return { data: null, error: savedOptions.error };
    }
    const version = await writeVersion(client, question, {
      stem: nextStem,
      explanation: nextExplanation,
      difficulty: nextDifficulty,
      options: nextOptions,
      correctPositions: nextCorrect,
      changeNote: patch.changeNote ?? 'Manual edit.',
    });
    if (version.error) return { data: null, error: version.error };
  }

  const nextStatus = contentChanged ? statusAfterEdit(question.status) : question.status;
  const updated = await updateQuestionRow(client, userId, questionId, {
    paperId: patch.paperId,
    subjectId: patch.subjectId,
    chapterId: patch.chapterId,
    topicId: patch.topicId,
    sourceDocumentId: patch.sourceDocumentId,
    sourceChapterId: patch.sourceChapterId,
    stem: patch.stem,
    explanation: patch.explanation,
    difficulty: patch.difficulty,
    syllabusMappingStatus: patch.syllabusMappingStatus,
    duplicateKey: nextKeyText,
    status: nextStatus === question.status ? undefined : nextStatus,
  });
  if (updated.error) return { data: null, error: updated.error };

  if (patch.sources !== undefined) {
    const sources = await prepareSources(client, userId, patch.sources);
    if (sources.error) return { data: null, error: sources.error };
    const saved = await replaceQuestionSources(client, questionId, sources.data ?? []);
    if (saved.error) return { data: null, error: saved.error };
  }

  if (patch.tags !== undefined) {
    const savedTags = await replaceQuestionTags(client, questionId, patch.tags);
    if (savedTags.error) return { data: null, error: savedTags.error };
  }

  if (contentChanged) {
    await insertReview(client, userId, questionId, 'revised', patch.changeNote ?? null, {
      version: updated.data?.currentVersion ?? null,
      statusAfterEdit: nextStatus,
    });
  }

  return loadDetail(client, userId, updated.data ?? question);
}

export async function changeQuestionStatus(
  client: SupabaseClient,
  userId: string,
  questionId: string,
  status: QuestionStatus,
  reason: string | null,
): Promise<ApiResult<QuestionDetail>> {
  const current = await getQuestionForUser(client, userId, questionId);
  if (current.error) return { data: null, error: current.error };
  const question = current.data;
  if (!question) return fail('not_found', 'That question was not found.');
  if (!canTransitionQuestion(question.status, status)) {
    return fail('conflict', `A question in state "${question.status}" cannot become "${status}".`);
  }

  if (status === 'approved') {
    const [options, key] = await Promise.all([
      listOptions(client, questionId),
      getQuestionKey(client, questionId),
    ]);
    if (options.error) return { data: null, error: options.error };
    if (key.error) return { data: null, error: key.error };

    const issues = validateQuestionDraft({
      questionType: question.questionType,
      stem: question.stem,
      options: (options.data ?? []).map((option) => ({ text: option.text })),
      correctPositions: key.data ?? [],
      explanation: question.explanation,
      difficulty: question.difficulty,
    });
    if (issues.length > 0) return fail('invalid_input', issues[0]!.message);
  }

  const now = new Date().toISOString();
  const updated = await updateQuestionRow(client, userId, questionId, {
    status,
    approvedAt: status === 'approved' ? now : status === 'draft' ? null : undefined,
    rejectedAt: status === 'rejected' ? now : status === 'approved' ? null : undefined,
    archivedAt: status === 'archived' ? now : status === 'draft' ? null : undefined,
  });
  if (updated.error) return { data: null, error: updated.error };

  const action =
    status === 'approved'
      ? 'approved'
      : status === 'rejected'
        ? 'rejected'
        : status === 'archived'
          ? 'archived'
          : question.status === 'archived'
            ? 'restored'
            : 'submitted';
  await insertReview(client, userId, questionId, action, reason, { previousStatus: question.status });

  return loadDetail(client, userId, updated.data ?? question);
}

// ---- Read views -----------------------------------------------------------

export interface QuestionListResult {
  questions: Question[];
  tags: Record<string, string[]>;
  total: number;
}

function matchesFilter(
  question: Question,
  filter: QuestionFilterInput,
  tags: string[],
  documentIds: string[],
): boolean {
  if (filter.paperId && question.paperId !== filter.paperId) return false;
  if (filter.subjectId && question.subjectId !== filter.subjectId) return false;
  if (filter.chapterId && question.chapterId !== filter.chapterId) return false;
  if (filter.topicId && question.topicId !== filter.topicId) return false;
  if (filter.status && question.status !== filter.status) return false;
  if (filter.difficulty && question.difficulty !== filter.difficulty) return false;
  if (filter.unmappedOnly && question.syllabusMappingStatus !== 'unmapped') return false;
  if (filter.documentId && !documentIds.includes(filter.documentId)) return false;
  if (filter.tag && !tags.includes(filter.tag)) return false;
  if (filter.search) {
    const needle = filter.search.toLowerCase();
    const haystack = `${question.stem} ${question.explanation ?? ''}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

export async function listQuestionsForUser(
  client: SupabaseClient,
  userId: string,
  filter: QuestionFilterInput = {},
): Promise<ApiResult<QuestionListResult>> {
  const questions = await listQuestions(client, userId);
  if (questions.error) return { data: null, error: questions.error };

  const ids = (questions.data ?? []).map((question) => question.id);
  const tags = await listTagsForQuestions(client, ids);
  if (tags.error) return { data: null, error: tags.error };
  const sources = await listSourcesForQuestions(client, ids);
  if (sources.error) return { data: null, error: sources.error };

  const filtered = (questions.data ?? []).filter((question) =>
    matchesFilter(
      question,
      filter,
      tags.data?.[question.id] ?? [],
      (sources.data?.[question.id] ?? [])
        .map((source) => source.documentId)
        .filter((id): id is string => id !== null),
    ),
  );

  const limited = filter.limit ? filtered.slice(0, filter.limit) : filtered;
  return {
    data: { questions: limited, tags: tags.data ?? {}, total: filtered.length },
    error: null,
  };
}

export function questionStats(questions: readonly Question[]): QuestionStats {
  const byStatus = Object.fromEntries(
    QUESTION_STATUSES.map((status) => [status, 0]),
  ) as Record<QuestionStatus, number>;
  const byDifficulty = { unknown: 0, easy: 0, medium: 0, hard: 0 };
  const byPaper: Record<string, number> = {};
  const bySubject: Record<string, number> = {};
  const byChapter: Record<string, number> = {};
  const byTopic: Record<string, number> = {};
  let unmapped = 0;
  let sourced = 0;
  let approvedUnmapped = 0;

  for (const question of questions) {
    byStatus[question.status] += 1;
    byDifficulty[question.difficulty] += 1;
    byPaper[question.paperId] = (byPaper[question.paperId] ?? 0) + 1;
    if (question.subjectId) bySubject[question.subjectId] = (bySubject[question.subjectId] ?? 0) + 1;
    if (question.chapterId) byChapter[question.chapterId] = (byChapter[question.chapterId] ?? 0) + 1;
    if (question.topicId) byTopic[question.topicId] = (byTopic[question.topicId] ?? 0) + 1;
    if (question.syllabusMappingStatus === 'unmapped') {
      unmapped += 1;
      if (question.status === 'approved') approvedUnmapped += 1;
    }
    if (question.sourceDocumentId) sourced += 1;
  }

  return {
    total: questions.length,
    byStatus,
    byPaper,
    bySubject,
    byChapter,
    byTopic,
    byDifficulty,
    unmapped,
    sourced,
    approvedUnmapped,
  };
}

export async function getQuestionDetail(
  client: SupabaseClient,
  userId: string,
  questionId: string,
): Promise<ApiResult<QuestionDetail>> {
  const question = await getQuestionForUser(client, userId, questionId);
  if (question.error) return { data: null, error: question.error };
  if (!question.data) return fail('not_found', 'That question was not found.');
  return loadDetail(client, userId, question.data);
}

// ---- Generation -----------------------------------------------------------

export interface GenerationBatchResult {
  provider: string;
  created: Question[];
  blocked: { stem: string; reasons: string[] }[];
  autoApproved: number;
  note: string;
}

/**
 * Generate candidates and store them honestly. No provider means no question.
 * A stored candidate is a draft/needs-review item unless every validation signal
 * passes and the caller asked for automatic approval.
 */
export async function generateQuestions(
  client: SupabaseClient,
  userId: string,
  input: GenerateQuestionsInput & { autoApprove?: boolean },
  deps: { provider?: QuestionGenerationProvider } = {},
): Promise<ApiResult<GenerationBatchResult>> {
  const provider = deps.provider ?? createQuestionGenerationProvider();
  if (!provider.isConfigured()) {
    return fail(
      'provider_not_configured',
      'Question generation needs an AI provider, and none is configured. Write questions by hand instead. No question was generated.',
    );
  }

  const document = await getDocumentForUser(client, userId, input.documentId);
  if (document.error) return { data: null, error: document.error };
  const sourceDocument = document.data;
  if (!sourceDocument) return fail('not_found', 'That source document was not found.');

  const pages = await listPages(client, sourceDocument.id);
  if (pages.error) return { data: null, error: pages.error };
  const pageRows = (pages.data ?? []).filter(
    (page) => input.pageNumbers.includes(page.pageNumber) && page.status === 'extracted',
  );
  if (pageRows.length === 0) {
    return fail('invalid_input', 'None of those pages has extracted text.');
  }

  const sourceText = pageRows
    .map((page) => `[पृष्ठ ${page.pageNumber}]\n${page.textContent.trim()}`)
    .join('\n\n');
  const extractionNeedsReview = pageRows.some((page) => page.needsReview);
  const confidences = pageRows
    .map((page) => page.confidence)
    .filter((value): value is number => value !== null);
  const extractionConfidence = confidences.length > 0 ? Math.min(...confidences) : null;

  const generated = await provider.generate({
    paperId: input.paperId,
    documentId: sourceDocument.id,
    chapterId: input.chapterId,
    pageNumbers: pageRows.map((page) => page.pageNumber),
    sourceText,
    count: input.count,
    language: input.language,
    difficulty: input.difficulty,
  });
  if (generated.error) return { data: null, error: generated.error };

  const existing = await listQuestions(client, userId);
  if (existing.error) return { data: null, error: existing.error };
  const candidates: DuplicateCandidate[] = (existing.data ?? []).map((question) => ({
    id: question.id,
    stem: question.stem,
    status: question.status,
  }));

  const review = reviewGeneratedCandidates({
    candidates: generated.data.questions.slice(0, input.count),
    existing: candidates,
    allowedPageNumbers: pageRows.map((page) => page.pageNumber),
    extractionNeedsReview,
    extractionConfidence,
    sourceExcerptLength: sourceText.length,
  });

  const created: Question[] = [];
  let autoApproved = 0;

  for (const accepted of review.accepted) {
    const status: QuestionStatus =
      accepted.validation.decision === 'auto_approve' && input.autoApprove === true
        ? 'approved'
        : 'needs_review';
    const now = new Date().toISOString();
    const options = normaliseOptions(
      accepted.candidate.options.map((text) => ({ text })),
    );
    const key = duplicateKey(accepted.candidate.stem);
    if (key.length < 5) continue;

    const inserted = await insertQuestion(client, {
      userId,
      paperId: input.paperId,
      subjectId: null,
      chapterId: null,
      topicId: null,
      sourceDocumentId: sourceDocument.id,
      sourceChapterId: input.chapterId,
      questionType: 'mcq_single',
      stem: accepted.candidate.stem,
      explanation: accepted.candidate.explanation,
      difficulty: accepted.candidate.difficulty ?? input.difficulty ?? 'unknown',
      status,
      origin: 'generated',
      generationProvider: generated.data.provider,
      aiModel: generated.data.model,
      duplicateKey: key,
      syllabusMappingStatus: 'unmapped',
    });
    if (inserted.error) continue;

    const question = inserted.data;
    const optionRows = await replaceOptions(client, question.id, options);
    if (optionRows.error) {
      await deleteQuestionRow(client, userId, question.id);
      continue;
    }

    const version = await writeVersion(client, question, {
      stem: accepted.candidate.stem,
      explanation: accepted.candidate.explanation,
      difficulty: question.difficulty,
      options,
      correctPositions: [...accepted.candidate.correctPositions],
      changeNote: `Generated by ${generated.data.provider}.`,
    });
    if (version.error) {
      await deleteQuestionRow(client, userId, question.id);
      continue;
    }

    const citedPages = accepted.candidate.pageNumbers ?? [];
    const pageToUse = citedPages.length > 0 ? citedPages : pageRows.map((page) => page.pageNumber);
    const sources = await prepareSources(
      client,
      userId,
      pageToUse.map((pageNumber) => {
        const page = pageRows.find((row) => row.pageNumber === pageNumber);
        return {
          documentId: sourceDocument.id,
          documentChapterId: input.chapterId,
          pageNumber,
          pageEnd: pageNumber,
          excerpt: page ? excerptOf(page.textContent) : null,
          sourceType: 'document' as const,
        };
      }),
    );
    if (sources.error) continue;
    await replaceQuestionSources(client, question.id, sources.data ?? []);

    await insertReview(client, userId, question.id, status === 'approved' ? 'approved' : 'submitted', null, {
      validation: accepted.validation,
      generatedFrom: { documentId: sourceDocument.id, pageNumbers: pageToUse },
    });

    if (status === 'approved' && now) autoApproved += 1;
    created.push({ ...question, status, currentVersion: version.data ?? 1, approvedAt: status === 'approved' ? now : null });
  }

  return {
    data: {
      provider: generated.data.provider,
      created,
      blocked: review.blocked.map((item) => ({
        stem: item.candidate.stem,
        reasons: [...item.structuralIssues, ...item.validation.reasons],
      })),
      autoApproved,
      note:
        input.autoApprove === true
          ? 'High-confidence generated questions were approved only when every signal passed. The rest wait in review.'
          : 'Generated questions were added to the review queue. Nothing was auto-approved.',
    },
    error: null,
  };
}

/** Duplicate warning for the editor before saving. */
export async function checkDuplicate(
  client: SupabaseClient,
  userId: string,
  stem: string,
  excludeId?: string,
): Promise<ApiResult<{ exactId: string | null; similarity: number }>> {
  const existing = await listQuestions(client, userId);
  if (existing.error) return { data: null, error: existing.error };

  const rows = (existing.data ?? [])
    .filter((question) => question.id !== excludeId)
    .map((question) => ({ id: question.id, stem: question.stem, status: question.status }));
  const report = findDuplicates({ stem }, rows);

  return {
    data: { exactId: report.exact?.id ?? null, similarity: highestSimilarity(stem, rows) },
    error: null,
  };
}

export type { GenerationReview, ValidationOutcome };
