import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { AI_LIMITS } from '../../shared/constants/ai';
import type { AiDraftQuestion, RetrievedSource } from '../../shared/types/ai';
import type { AiRouter } from '../../services/ai/router';
import { insertDraftQuestions } from '../../services/database/ai-repository';
import { buildQuestionPrompt } from './prompts';
import { retrieveContext } from './retrieval';
import { shorten } from './untrusted-content';

/**
 * Draft practice questions from the user's own sources.
 *
 * A draft goes to `ai_generated_questions` only. It never enters the official
 * `questions` bank, and nothing here approves, scores or schedules it. A page
 * number the model invents is dropped.
 */

export interface DraftCandidate {
  stem: string;
  options: { position: number; text: string }[];
  correctPositions: number[];
  explanation: string | null;
  pageNumbers: number[];
}

export interface ParsedDrafts {
  candidates: DraftCandidate[];
  rejected: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Read a JSON array from a model answer, tolerating a code fence. */
export function extractJsonArray(text: string): unknown[] {
  const withoutFence = text.replace(/```(?:json)?/gi, '').trim();
  const start = withoutFence.indexOf('[');
  const end = withoutFence.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const parsed: unknown = JSON.parse(withoutFence.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseDraftPayload(
  text: string,
  allowedPageNumbers: readonly number[],
): ParsedDrafts {
  const allowedPages = new Set(allowedPageNumbers);
  const candidates: DraftCandidate[] = [];
  const seenStems = new Set<string>();
  let rejected = 0;

  for (const entry of extractJsonArray(text)) {
    const record = asRecord(entry);
    const stem = typeof record?.stem === 'string' ? record.stem.trim() : '';
    const rawOptions = Array.isArray(record?.options) ? record.options : [];
    const options = rawOptions
      .map((option, index) => {
        if (typeof option === 'string') return { position: index + 1, text: option.trim() };
        const row = asRecord(option);
        return {
          position: index + 1,
          text: typeof row?.text === 'string' ? row.text.trim() : '',
        };
      })
      .filter((option) => option.text.length > 0);

    const rawCorrect = Array.isArray(record?.correctPositions) ? record.correctPositions : [];
    const correctPositions = rawCorrect
      .filter((value): value is number => typeof value === 'number' && Number.isInteger(value))
      .filter((value) => value >= 1 && value <= options.length);

    const claimedPages = Array.isArray(record?.pageNumbers)
      ? record.pageNumbers.filter((value): value is number => typeof value === 'number' && Number.isInteger(value))
      : [];
    const pageNumbers = claimedPages.filter((page) => allowedPages.has(page));

    const explanation = typeof record?.explanation === 'string' ? record.explanation.trim() : null;
    const stemKey = stem.toLowerCase();

    const valid =
      stem.length >= 5 &&
      stem.length <= 4000 &&
      options.length >= 2 &&
      options.length <= 6 &&
      correctPositions.length === 1 &&
      !seenStems.has(stemKey);

    if (!valid) {
      rejected += 1;
      continue;
    }

    seenStems.add(stemKey);
    candidates.push({
      stem,
      options,
      correctPositions,
      explanation: explanation ? shorten(explanation, 2000) : null,
      pageNumbers,
    });
  }

  return { candidates, rejected };
}

export interface DraftQuestionsInput {
  client: SupabaseClient;
  router: AiRouter;
  userId: string;
  documentId: string | null;
  topic: string;
  count: number;
  language: 'ne' | 'en';
}

export interface DraftQuestionsResult {
  drafts: AiDraftQuestion[];
  rejected: number;
  sources: RetrievedSource[];
  warnings: string[];
  provider: { id: string; model: string | null; isMock: boolean; fallbackUsed: boolean };
}

export async function generateDraftQuestions(
  input: DraftQuestionsInput,
): Promise<ApiResult<DraftQuestionsResult>> {
  const count = Math.max(1, Math.min(input.count, AI_LIMITS.generatedQuestionsMax));

  const retrieval = await retrieveContext(input.client, input.userId, input.topic, {
    documentId: input.documentId,
    contextMaxChars: input.router.config.contextMaxChars,
  });
  if (retrieval.error) return { data: null, error: retrieval.error };

  const prompt = buildQuestionPrompt({
    topic: input.topic,
    sources: retrieval.data.sources,
    count,
    language: input.language,
  });

  const generated = await input.router.generate({
    userId: input.userId,
    messages: prompt,
    maxOutputTokens: input.router.config.maxOutputTokens,
  });
  if (generated.error) return { data: null, error: generated.error };

  const allowedPages = retrieval.data.sources
    .map((source) => source.pageNumber)
    .filter((page): page is number => page !== null);
  const parsed = parseDraftPayload(generated.data.text, allowedPages);
  if (parsed.candidates.length === 0) {
    return {
      data: null,
      error: {
        code: 'processing_failed',
        message: 'The AI answer held no usable question. Nothing was saved.',
      },
    };
  }

  const warnings: string[] = [...retrieval.data.notes];
  if (parsed.rejected > 0) {
    warnings.push(`${parsed.rejected} generated question(s) failed checks and were not saved.`);
  }
  if (generated.data.isMock) {
    warnings.push('These drafts came from the local test provider, not a real AI model.');
  }

  const inserted = await insertDraftQuestions(
    input.client,
    parsed.candidates.slice(0, count).map((candidate) => ({
      userId: input.userId,
      documentId: input.documentId,
      pageNumbers: candidate.pageNumbers,
      stem: candidate.stem,
      options: candidate.options,
      correctPositions: candidate.correctPositions,
      explanation: candidate.explanation,
      provider: generated.data.provider,
      model: generated.data.model,
    })),
  );
  if (inserted.error) return { data: null, error: inserted.error };

  return {
    data: {
      drafts: inserted.data,
      rejected: parsed.rejected,
      sources: retrieval.data.sources,
      warnings,
      provider: {
        id: generated.data.provider,
        model: generated.data.model,
        isMock: generated.data.isMock,
        fallbackUsed: generated.data.fallbackUsed,
      },
    },
    error: null,
  };
}
