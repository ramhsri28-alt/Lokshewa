import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { AI_LIMITS } from '../../shared/constants/ai';
import type { AiAnswer, RetrievedSource } from '../../shared/types/ai';
import type { AiRouter } from '../../services/ai/router';
import {
  getConversationForUser,
  insertCitations,
  insertConversation,
  insertMessage,
  updateConversationRow,
  type NewCitationValues,
} from '../../services/database/ai-repository';
import { guardAnswerKeyRequest, isActiveAttemptStatus, verifyPageReferences } from './exam-safety';
import { retrieveMemoriesForPrompt } from './memory-service';
import { buildChatPrompt } from './prompts';
import { retrieveContext } from './retrieval';
import { shorten } from './untrusted-content';

/**
 * One answered chat turn.
 *
 * Order of work:
 * 1. Refuse an answer-key request while an attempt is open.
 * 2. Resolve or create the conversation.
 * 3. Retrieve the user's own sources and saved memory.
 * 4. Store the user message.
 * 5. Ask the provider.
 * 6. Check page numbers, then store the answer with citations that really exist.
 *
 * A provider failure stores no answer text. Nothing is invented.
 */

export interface AnswerQuestionInput {
  client: SupabaseClient;
  router: AiRouter;
  userId: string;
  message: string;
  conversationId?: string | null;
  documentId?: string | null;
  language?: 'ne' | 'en';
}

interface AttemptStatusRow {
  id: string;
  status: string;
}

/** Count attempts that are still open. Only a status is read. */
async function countActiveAttempts(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<number>> {
  const { data, error } = await client
    .from('examination_attempts')
    .select('id, status')
    .eq('user_id', userId);
  if (error) {
    return { data: null, error: { code: 'server_error', message: 'Your attempts could not be read.' } };
  }
  const rows = (data as AttemptStatusRow[] | null) ?? [];
  return { data: rows.filter((row) => isActiveAttemptStatus(row.status)).length, error: null };
}

/** Source numbers the text cites. An out-of-range number is ignored. */
export function citedSourceIndexes(
  text: string,
  sources: readonly RetrievedSource[],
): number[] {
  const found = new Set<number>();
  for (const match of text.matchAll(/\[source\s+(\d{1,2})\]/gi)) {
    const index = Number.parseInt(match[1] ?? '', 10);
    if (Number.isFinite(index) && index >= 1 && index <= sources.length) found.add(index);
  }
  return [...found].sort((a, b) => a - b);
}

export async function answerQuestion(input: AnswerQuestionInput): Promise<ApiResult<AiAnswer>> {
  const message = input.message.trim();
  if (message.length === 0 || message.length > AI_LIMITS.messageMaxLength) {
    return {
      data: null,
      error: {
        code: 'invalid_input',
        message: `Write a question of at most ${AI_LIMITS.messageMaxLength} characters.`,
      },
    };
  }

  const active = await countActiveAttempts(input.client, input.userId);
  if (active.error) return { data: null, error: active.error };

  const guard = guardAnswerKeyRequest({
    message,
    activeAttemptCount: active.data,
  });
  if (guard.blocked) {
    return {
      data: null,
      error: { code: 'forbidden', message: guard.message ?? 'That answer is protected.' },
    };
  }

  // Conversation
  let conversationId = input.conversationId ?? null;
  if (conversationId) {
    const existing = await getConversationForUser(input.client, input.userId, conversationId);
    if (existing.error) return { data: null, error: existing.error };
    if (!existing.data) {
      return { data: null, error: { code: 'not_found', message: 'That conversation was not found.' } };
    }
  } else {
    const created = await insertConversation(input.client, {
      userId: input.userId,
      title: shorten(message, AI_LIMITS.titleMaxLength),
    });
    if (created.error) return { data: null, error: created.error };
    conversationId = created.data.id;
  }

  // Retrieval and memory
  const retrieval = await retrieveContext(input.client, input.userId, message, {
    documentId: input.documentId ?? null,
    contextMaxChars: input.router.config.contextMaxChars,
  });
  if (retrieval.error) return { data: null, error: retrieval.error };

  const memories = await retrieveMemoriesForPrompt(input.client, input.userId, message);
  if (memories.error) return { data: null, error: memories.error };

  const storedUserMessage = await insertMessage(input.client, {
    conversationId,
    userId: input.userId,
    role: 'user',
    content: message,
  });
  if (storedUserMessage.error) return { data: null, error: storedUserMessage.error };

  const prompt = buildChatPrompt({
    question: message,
    sources: retrieval.data.sources,
    memories: memories.data,
    language: input.language ?? 'en',
    hasActiveAttempt: active.data > 0,
  });

  const generated = await input.router.generate({ userId: input.userId, messages: prompt });
  if (generated.error) {
    // The user message stays. No assistant text is stored or simulated.
    return { data: null, error: generated.error };
  }

  const warnings: string[] = [...retrieval.data.notes];
  const pageCheck = verifyPageReferences(generated.data.text, retrieval.data.sources);
  if (pageCheck.droppedPages.length > 0) {
    warnings.push(
      `The answer named page ${pageCheck.droppedPages.join(', ')}, which was not in the retrieved source. Do not trust that reference.`,
    );
  }
  if (generated.data.isMock) {
    warnings.push('This is a fixed local test answer. It is not real AI output.');
  }

  const allowedText = pageCheck.text.slice(0, AI_LIMITS.answerMaxLength);
  const storedAnswer = await insertMessage(input.client, {
    conversationId,
    userId: input.userId,
    role: 'assistant',
    content: allowedText,
    provider: generated.data.provider,
    model: generated.data.model,
    isMock: generated.data.isMock,
    finishReason: generated.data.finishReason,
    promptTokens: generated.data.usage.promptTokens,
    completionTokens: generated.data.usage.completionTokens,
  });
  if (storedAnswer.error) return { data: null, error: storedAnswer.error };

  const cited = citedSourceIndexes(allowedText, retrieval.data.sources);
  if (cited.length === 0 && retrieval.data.sources.length > 0) {
    warnings.push('The answer cited no source, so no citation was saved.');
  }

  let citations = storedAnswer.data.citations;
  if (cited.length > 0) {
    const rows: NewCitationValues[] = cited.map((index) => {
      const source = retrieval.data.sources[index - 1] as RetrievedSource;
      return {
        messageId: storedAnswer.data.id,
        sourceType: source.sourceType,
        documentId: source.documentId,
        pageNumber: source.pageNumber,
        noteId: source.noteId,
        questionId: source.questionId,
        memoryId: source.memoryId,
        excerpt: shorten(source.excerpt, AI_LIMITS.excerptMaxLength),
        verified: source.verified,
      };
    });
    const saved = await insertCitations(input.client, rows);
    if (saved.error) return { data: null, error: saved.error };
    citations = saved.data;
  }

  const touched = await updateConversationRow(input.client, input.userId, conversationId, {
    provider: generated.data.provider,
    model: generated.data.model,
    lastMessageAt: new Date().toISOString(),
  });
  if (touched.error) return { data: null, error: touched.error };

  return {
    data: {
      conversationId,
      message: { ...storedAnswer.data, citations },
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
