import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type { RetrievedSource } from '../../shared/types/ai';
import { AI_LIMITS } from '../../shared/constants/ai';
import { getDocumentForUser, listDocumentsForUser } from '../../services/database/documents-repository';
import { listNotesForUser } from '../../services/database/notes-repository';
import { listQuestions, listOptionsForQuestions } from '../../services/database/questions-repository';
import { listMemoriesForUser } from '../../services/database/ai-repository';
import { isResultEligibleStatus } from './exam-safety';
import { buildContextBlock } from './prompts';
import { shorten } from './untrusted-content';
import type { AiMemory } from '../../shared/types/ai';

/**
 * Retrieval layer.
 *
 * Every query is limited to the signed-in user before a row is read. A source
 * is `verified` only when this code read the row. A page number exists only
 * because a page row exists. No vector backend is required: a keyword score
 * over stored text is the fallback, and an embedding column is prepared for a
 * later upgrade.
 */

export interface RetrievalOptions {
  /** Focus on one document the user owns. */
  documentId?: string | null;
  maxSources?: number;
  /** Characters of source text the prompt may hold. */
  contextMaxChars?: number;
  include?: Partial<{
    documents: boolean;
    notes: boolean;
    questions: boolean;
    results: boolean;
    memories: boolean;
  }>;
}

export interface RetrievalResult {
  sources: RetrievedSource[];
  contextText: string;
  /** Honest notes about what could not be read. */
  notes: string[];
}

interface PageRow {
  id: string;
  document_id: string;
  page_number: number;
  text_content: string;
  needs_review: boolean;
  extraction_method: string;
  status: string;
}

interface AttemptRow {
  id: string;
  status: string;
  mode: string;
  score: number | string | null;
  max_score: number | string | null;
  correct_count: number;
  wrong_count: number;
  unanswered_count: number;
  submitted_at: string | null;
}

interface ResultRow {
  attempt_id: string;
  question_id: string | null;
  is_correct: boolean;
  selected_options: string[] | null;
  correct_positions: number[] | null;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where', 'which',
  'why', 'how', 'does', 'did', 'was', 'were', 'are', 'you', 'your', 'have', 'has', 'can',
  'please', 'explain', 'about', 'into', 'than', 'then', 'them', 'they', 'there', 'here',
]);

export function queryTokens(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(words.filter((word) => !STOP_WORDS.has(word)))].slice(0, 24);
}

/** Count how many query words appear in a text. Case-insensitive. */
export function scoreText(text: string, tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const haystack = text.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) score += 1;
  }
  return score;
}

/** A short window around the first matching word. */
export function excerptAround(
  text: string,
  tokens: readonly string[],
  max: number = AI_LIMITS.excerptMaxLength,
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const lowered = clean.toLowerCase();
  const positions = tokens
    .map((token) => lowered.indexOf(token))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b);
  const anchor = positions[0] ?? 0;
  const start = Math.max(0, anchor - Math.floor(max / 3));
  return shorten(clean.slice(start), max);
}

function contentKey(source: RetrievedSource): string {
  return `${source.sourceType}:${source.sourceId}:${source.pageNumber ?? 'none'}`;
}

/** Remove duplicate references and duplicate identical excerpts. */
export function dedupeSources(sources: readonly RetrievedSource[]): RetrievedSource[] {
  const seenRefs = new Set<string>();
  const seenText = new Set<string>();
  const kept: RetrievedSource[] = [];
  for (const source of sources) {
    const ref = contentKey(source);
    const text = source.excerpt.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seenRefs.has(ref)) continue;
    if (text.length > 40 && seenText.has(text)) continue;
    seenRefs.add(ref);
    if (text.length > 40) seenText.add(text);
    kept.push(source);
  }
  return kept;
}

/**
 * Order memory rows for one question.
 *
 * A row is used only when a question word appears in it, with one exception: a
 * user-confirmed learning preference applies to every answer. An unrelated
 * memory is never put in a prompt just because it exists.
 */
export function rankMemories(
  memories: readonly AiMemory[],
  query: string,
  limit: number = AI_LIMITS.maxMemoriesPerAnswer,
): AiMemory[] {
  const tokens = queryTokens(query);
  return memories
    .map((memory) => ({ memory, score: scoreText(memory.content, tokens) }))
    .filter(
      (entry) =>
        entry.score > 0 ||
        (entry.memory.verified && entry.memory.category === 'learning_preference'),
    )
    .sort(
      (left, right) =>
        Number(right.memory.verified) - Number(left.memory.verified) ||
        right.score - left.score,
    )
    .slice(0, limit)
    .map((entry) => entry.memory);
}

/**
 * Cut the source list to a character budget.
 *
 * The budget counts the excerpt plus its label, so the prompt cannot grow past
 * the configured limit however many sources exist. The first source is always
 * kept. A later source is skipped when it does not fit.
 */
export function fitToContextBudget(
  sources: readonly RetrievedSource[],
  maxChars: number = AI_LIMITS.contextMaxChars,
): RetrievedSource[] {
  const budget = Math.max(200, maxChars);
  const kept: RetrievedSource[] = [];
  let used = 0;
  for (const source of sources) {
    const cost = source.excerpt.length + (source.documentTitle?.length ?? 0) + 40;
    if (kept.length > 0 && used + cost > budget) continue;
    kept.push(source);
    used += cost;
  }
  return kept;
}

function source(input: {
  sourceType: RetrievedSource['sourceType'];
  sourceId: string;
  documentId?: string | null;
  documentTitle?: string | null;
  pageNumber?: number | null;
  noteId?: string | null;
  questionId?: string | null;
  memoryId?: string | null;
  excerpt: string;
  score: number;
  reviewState?: string | null;
}): RetrievedSource {
  return {
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    documentId: input.documentId ?? null,
    documentTitle: input.documentTitle ?? null,
    pageNumber: input.pageNumber ?? null,
    noteId: input.noteId ?? null,
    questionId: input.questionId ?? null,
    memoryId: input.memoryId ?? null,
    excerpt: input.excerpt,
    score: input.score,
    verified: true,
    reviewState: input.reviewState ?? null,
  };
}

/**
 * Read the user's own material for one question.
 *
 * Order: pages of uploaded documents, notes, approved questions, submitted
 * results, saved memory. Each part is optional.
 */
export async function retrieveContext(
  client: SupabaseClient,
  userId: string,
  query: string,
  options: RetrievalOptions = {},
): Promise<ApiResult<RetrievalResult>> {
  const include = {
    documents: true,
    notes: true,
    questions: true,
    results: true,
    memories: true,
    ...options.include,
  };
  const maxSources = Math.max(1, Math.min(options.maxSources ?? AI_LIMITS.maxSourcesPerAnswer, 20));
  const tokens = queryTokens(query);
  const notes: string[] = [];
  const collected: RetrievedSource[] = [];

  // ---- Document pages -----------------------------------------------------
  if (include.documents) {
    const documents = await listDocumentsForUser(client, userId);
    if (documents.error) return { data: null, error: documents.error };

    let owned = documents.data.filter((document) => document.status !== 'deleted');
    if (options.documentId) {
      const focused = await getDocumentForUser(client, userId, options.documentId);
      if (focused.error) return { data: null, error: focused.error };
      if (!focused.data) {
        notes.push('That document is not in your library, so no page was read from it.');
        owned = [];
      } else {
        owned = [focused.data];
      }
    }

    const documentIds = owned.map((document) => document.id);
    if (documentIds.length > 0) {
      const pages = await client
        .from('document_pages')
        .select('id, document_id, page_number, text_content, needs_review, extraction_method, status')
        .in('document_id', documentIds)
        .order('page_number', { ascending: true });
      if (pages.error) {
        return { data: null, error: { code: 'server_error', message: 'Page text could not be read.' } };
      }
      const rows = (pages.data as PageRow[] | null) ?? [];
      const titleById = new Map(owned.map((document) => [document.id, document.title]));
      const scored = rows
        .filter((row) => row.text_content.trim().length > 0)
        .map((row) => ({
          row,
          score: scoreText(row.text_content, tokens),
        }))
        .sort((left, right) => right.score - left.score || left.row.page_number - right.row.page_number);

      // With a focused document and no keyword hit, the first pages still
      // summarise it. Without focus, an unscored page is not useful.
      const chosen = scored.filter((entry) => entry.score > 0).slice(0, maxSources);
      if (chosen.length === 0 && options.documentId) {
        chosen.push(...scored.slice(0, Math.min(3, maxSources)));
        if (chosen.length > 0) notes.push('No page matched the question words, so the first pages were read.');
      }
      if (rows.length === 0) notes.push('That document has no extracted page text yet.');

      for (const entry of chosen) {
        collected.push(
          source({
            sourceType: 'document_page',
            sourceId: entry.row.id,
            documentId: entry.row.document_id,
            documentTitle: titleById.get(entry.row.document_id) ?? null,
            pageNumber: entry.row.page_number,
            excerpt: excerptAround(entry.row.text_content, tokens),
            score: entry.score,
            reviewState: entry.row.needs_review ? 'needs_review' : entry.row.extraction_method,
          }),
        );
      }
    }
  }

  // ---- Notes --------------------------------------------------------------
  if (include.notes && collected.length < maxSources) {
    const notesResult = await listNotesForUser(client, userId);
    if (notesResult.error) return { data: null, error: notesResult.error };
    const approved = notesResult.data
      .filter((note) => note.status === 'approved' || note.status === 'generated')
      .map((note) => ({ note, score: scoreText(`${note.title} ${note.body}`, tokens) }))
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, maxSources - collected.length);
    for (const entry of approved) {
      collected.push(
        source({
          sourceType: 'study_note',
          sourceId: entry.note.id,
          documentId: entry.note.documentId,
          noteId: entry.note.id,
          excerpt: excerptAround(`${entry.note.title}. ${entry.note.body}`, tokens),
          score: entry.score,
          reviewState: entry.note.status,
        }),
      );
    }
  }

  // ---- Approved questions -------------------------------------------------
  if (include.questions && collected.length < maxSources) {
    const questions = await listQuestions(client, userId);
    if (questions.error) return { data: null, error: questions.error };
    const approved = questions.data
      .filter((question) => question.status === 'approved')
      .map((question) => ({
        question,
        score: scoreText(`${question.stem} ${question.explanation ?? ''}`, tokens),
      }))
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, maxSources - collected.length);

    if (approved.length > 0) {
      const options = await listOptionsForQuestions(
        client,
        approved.map((entry) => entry.question.id),
      );
      if (options.error) return { data: null, error: options.error };
      const optionsByQuestion = new Map<string, string[]>();
      for (const option of Object.values(options.data).flat()) {
        const list = optionsByQuestion.get(option.questionId) ?? [];
        list.push(`${option.position}. ${option.text}`);
        optionsByQuestion.set(option.questionId, list);
      }
      for (const entry of approved) {
        collected.push(
          source({
            sourceType: 'question',
            sourceId: entry.question.id,
            questionId: entry.question.id,
            excerpt: excerptAround(
              `${entry.question.stem} Options: ${(optionsByQuestion.get(entry.question.id) ?? []).join(' ')}`,
              tokens,
            ),
            score: entry.score,
            reviewState: 'approved',
          }),
        );
      }
    }
  }

  // ---- Submitted results --------------------------------------------------
  if (include.results && collected.length < maxSources) {
    const attempts = await client
      .from('examination_attempts')
      .select('id, status, mode, score, max_score, correct_count, wrong_count, unanswered_count, submitted_at')
      .eq('user_id', userId);
    if (attempts.error) {
      return { data: null, error: { code: 'server_error', message: 'Your attempts could not be read.' } };
    }
    const eligible = ((attempts.data as AttemptRow[] | null) ?? []).filter((attempt) =>
      isResultEligibleStatus(attempt.status),
    );
    if (eligible.length > 0) {
      const results = await client
        .from('practice_attempt_results')
        .select('attempt_id, question_id, is_correct, selected_options, correct_positions')
        .in('attempt_id', eligible.map((attempt) => attempt.id));
      if (results.error) {
        return { data: null, error: { code: 'server_error', message: 'Your results could not be read.' } };
      }
      const rows = (results.data as ResultRow[] | null) ?? [];
      const stems = new Map<string, string>();
      if (rows.length > 0) {
        const questions = await listQuestions(client, userId);
        if (questions.error) return { data: null, error: questions.error };
        for (const question of questions.data) stems.set(question.id, question.stem);
      }
      for (const attempt of eligible) {
        const own = rows.filter((row) => row.attempt_id === attempt.id);
        const wrong = own.filter((row) => !row.is_correct);
        const parts = [
          `Submitted ${attempt.mode.replace(/_/g, ' ')} attempt on ${attempt.submitted_at ?? 'an earlier date'}.`,
          `Score ${attempt.score ?? '?'} of ${attempt.max_score ?? '?'}.`,
          `${attempt.correct_count} correct, ${attempt.wrong_count} wrong, ${attempt.unanswered_count} unanswered.`,
        ];
        if (wrong.length > 0) {
          parts.push(
            `Wrong answers: ${wrong
              .slice(0, 5)
              .map((row) =>
                [
                  row.question_id ? stems.get(row.question_id) ?? 'a question' : 'a question',
                  `your answer ${(row.selected_options ?? []).join(', ') || 'none'}`,
                  `correct ${(row.correct_positions ?? []).join(', ') || 'not recorded'}`,
                ].join(' — '),
              )
              .join('; ')}.`,
          );
        }
        const text = parts.join(' ');
        const score = scoreText(text, tokens);
        // A submitted result is read only when the question is about it. Its
        // score is the real keyword score, never a fixed value.
        if (score <= 0) continue;
        collected.push(
          source({
            sourceType: 'examination_result',
            sourceId: attempt.id,
            excerpt: text,
            score,
            reviewState: attempt.status,
          }),
        );
      }
    }
  }

  // ---- Saved memory -------------------------------------------------------
  if (include.memories) {
    const memories = await listMemoriesForUser(client, userId, { status: 'active' });
    if (memories.error) return { data: null, error: memories.error };
    const relevant = rankMemories(memories.data, query, AI_LIMITS.maxMemoriesPerAnswer);
    for (const memory of relevant) {
      collected.push(
        source({
          sourceType: 'memory',
          sourceId: memory.id,
          memoryId: memory.id,
          excerpt: shorten(memory.content, AI_LIMITS.excerptMaxLength),
          score: scoreText(memory.content, tokens),
          reviewState: memory.verified ? 'user_confirmed' : 'unconfirmed',
        }),
      );
    }
  }

  // Material comes first in citation order, then memory. Each group is deduped
  // separately, and the whole list is cut to the context budget so the prompt
  // cannot grow without limit.
  const material = dedupeSources(collected.filter((entry) => entry.sourceType !== 'memory')).slice(
    0,
    maxSources,
  );
  const memorySources = dedupeSources(
    collected.filter((entry) => entry.sourceType === 'memory'),
  ).slice(0, AI_LIMITS.maxMemoriesPerAnswer);
  const finalSources = fitToContextBudget(
    [...material, ...memorySources],
    options.contextMaxChars ?? AI_LIMITS.contextMaxChars,
  );

  return {
    data: {
      sources: finalSources,
      contextText: buildContextBlock(finalSources),
      notes,
    },
    error: null,
  };
}
