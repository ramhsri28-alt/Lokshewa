import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import { AI_LIMITS } from '../../shared/constants/ai';
import type { AiMemory, AiMemoryCategory, AiMemoryStatus, AiStoredMessage } from '../../shared/types/ai';
import {
  findActiveMemory,
  getConversationForUser,
  getMemoryForUser,
  insertMemory,
  listMemoriesForUser,
  listMessagesForConversation,
  updateMemoryRow,
} from '../../services/database/ai-repository';
import { rankMemories } from './retrieval';
import { shorten } from './untrusted-content';

/**
 * Hybrid AI memory.
 *
 * Short-term context is the current conversation. Durable memory is a small,
 * inspectable row per fact. Rules:
 * - Not every message is stored. A caller must ask for a memory.
 * - A chat turn never writes memory by itself. Only an explicit request does
 *   (`remember`), or an explicit conversation summary request. A temporary
 *   question therefore never becomes permanent memory.
 * - The same category and the same normalised text update one row instead of
 *   adding a duplicate.
 * - The user can edit, archive or delete a row.
 * - An AI-derived memory is `verified: false` until the user confirms it.
 * - Every query is limited to the signed-in user.
 */

export function normaliseMemoryContent(content: string): string {
  return content.replace(/\s+/g, ' ').trim();
}

/** A stable key per user, category and normalised content. */
export function memoryContentKey(category: AiMemoryCategory, content: string): string {
  const normalised = normaliseMemoryContent(content)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${category}:${normalised}`.slice(0, 300);
}

export interface RememberInput {
  userId: string;
  category: AiMemoryCategory;
  content: string;
  sourceReference?: string | null;
  sourceDocumentId?: string | null;
  confidence?: number | null;
  /** False for an AI-derived statement until the user confirms it. */
  verified?: boolean;
}

export interface RememberResult {
  memory: AiMemory;
  created: boolean;
}

export interface MemoryService {
  list(userId: string, filter?: { category?: AiMemoryCategory; status?: AiMemoryStatus }): Promise<ApiResult<AiMemory[]>>;
  remember(input: RememberInput): Promise<ApiResult<RememberResult>>;
  update(
    userId: string,
    memoryId: string,
    patch: {
      content?: string;
      confidence?: number | null;
      status?: AiMemoryStatus;
      sourceReference?: string | null;
      verified?: boolean;
    },
  ): Promise<ApiResult<AiMemory>>;
  forget(userId: string, memoryId: string): Promise<ApiResult<AiMemory>>;
  retrieve(userId: string, query: string, limit?: number): Promise<ApiResult<AiMemory[]>>;
}

export function createMemoryService(client: SupabaseClient): MemoryService {
  return {
    list: (userId, filter = {}) => listMemoriesForUser(client, userId, filter),

    async remember(input) {
      const content = normaliseMemoryContent(input.content);
      if (content.length < 3) {
        return {
          data: null,
          error: { code: 'invalid_input', message: 'A memory needs at least three characters.' },
        };
      }
      if (content.length > AI_LIMITS.memoryMaxLength) {
        return {
          data: null,
          error: {
            code: 'invalid_input',
            message: `A memory must be at most ${AI_LIMITS.memoryMaxLength} characters.`,
          },
        };
      }

      const key = memoryContentKey(input.category, content);
      const existing = await findActiveMemory(client, input.userId, input.category, key);
      if (existing.error) return { data: null, error: existing.error };

      if (existing.data) {
        const updated = await updateMemoryRow(client, input.userId, existing.data.id, {
          content,
          confidence: input.confidence ?? existing.data.confidence,
          verified: input.verified ?? existing.data.verified,
          sourceReference: input.sourceReference ?? existing.data.sourceReference,
          lastConfirmedAt: new Date().toISOString(),
        });
        if (updated.error) return { data: null, error: updated.error };
        return { data: { memory: updated.data, created: false }, error: null };
      }

      const inserted = await insertMemory(client, {
        userId: input.userId,
        category: input.category,
        content,
        contentKey: key,
        confidence: input.confidence ?? null,
        verified: input.verified ?? false,
        sourceReference: input.sourceReference ?? null,
        sourceDocumentId: input.sourceDocumentId ?? null,
      });
      if (inserted.error) return { data: null, error: inserted.error };
      return { data: { memory: inserted.data, created: true }, error: null };
    },

    async update(userId, memoryId, patch) {
      const current = await getMemoryForUser(client, userId, memoryId);
      if (current.error) return { data: null, error: current.error };
      if (!current.data) {
        return { data: null, error: { code: 'not_found', message: 'That memory was not found.' } };
      }
      const nextContent =
        patch.content === undefined ? undefined : normaliseMemoryContent(patch.content);
      if (nextContent !== undefined) {
        if (nextContent.length < 3) {
          return {
            data: null,
            error: { code: 'invalid_input', message: 'A memory needs at least three characters.' },
          };
        }
        if (nextContent.length > AI_LIMITS.memoryMaxLength) {
          return {
            data: null,
            error: {
              code: 'invalid_input',
              message: `A memory must be at most ${AI_LIMITS.memoryMaxLength} characters.`,
            },
          };
        }
      }
      const updated = await updateMemoryRow(client, userId, memoryId, {
        content: nextContent,
        contentKey:
          nextContent === undefined
            ? undefined
            : memoryContentKey(current.data.category, nextContent),
        confidence: patch.confidence,
        status: patch.status,
        sourceReference: patch.sourceReference,
        verified: patch.verified,
        lastConfirmedAt: new Date().toISOString(),
      });
      if (updated.error) return { data: null, error: updated.error };
      return { data: updated.data, error: null };
    },

    async forget(userId, memoryId) {
      const current = await getMemoryForUser(client, userId, memoryId);
      if (current.error) return { data: null, error: current.error };
      if (!current.data) {
        return { data: null, error: { code: 'not_found', message: 'That memory was not found.' } };
      }
      const updated = await updateMemoryRow(client, userId, memoryId, {
        status: 'deleted',
        lastConfirmedAt: new Date().toISOString(),
      });
      if (updated.error) return { data: null, error: updated.error };
      return { data: updated.data, error: null };
    },

    async retrieve(userId, query, limit = AI_LIMITS.maxMemoriesPerAnswer) {
      const memories = await listMemoriesForUser(client, userId, { status: 'active' });
      if (memories.error) return { data: null, error: memories.error };
      return { data: rankMemories(memories.data, query, limit), error: null };
    },
  };
}

/**
 * A short, deterministic summary of a conversation. It is not an AI summary and
 * is marked unverified. The user can delete it.
 */
export function buildConversationSummary(messages: readonly AiStoredMessage[]): string | null {
  const userMessages = messages.filter((message) => message.role === 'user' && message.content.trim());
  if (userMessages.length === 0) return null;
  const topics = userMessages
    .slice(-3)
    .map((message) => shorten(message.content, 120))
    .join(' | ');
  return shorten(
    `${userMessages.length} question(s) asked. Recent topics: ${topics}.`,
    AI_LIMITS.memoryMaxLength,
  );
}

/**
 * Save a summary of one conversation as memory, only when the user asks.
 *
 * It reads the turns of a conversation the user owns, so a summary can never
 * cover another user's conversation. The row starts unconfirmed: machine text
 * is not a user fact until the user confirms it.
 */
export async function summariseConversation(
  client: SupabaseClient,
  userId: string,
  conversationId: string,
): Promise<ApiResult<RememberResult>> {
  const conversation = await getConversationForUser(client, userId, conversationId);
  if (conversation.error) return { data: null, error: conversation.error };
  if (!conversation.data) {
    return { data: null, error: { code: 'not_found', message: 'That conversation was not found.' } };
  }

  const messages = await listMessagesForConversation(client, conversationId);
  if (messages.error) return { data: null, error: messages.error };

  const summary = buildConversationSummary(messages.data);
  if (!summary) {
    return {
      data: null,
      error: {
        code: 'invalid_input',
        message: 'That conversation has no question to summarise yet.',
      },
    };
  }

  const service = createMemoryService(client);
  return service.remember({
    userId,
    category: 'conversation_summary',
    content: summary,
    sourceReference: `conversation:${conversationId}`.slice(
      0,
      AI_LIMITS.memoryReferenceMaxLength,
    ),
    verified: false,
  });
}

/** Read the saved memory rows that belong to the user and match the question. */
export async function retrieveMemoriesForPrompt(
  client: SupabaseClient,
  userId: string,
  query: string,
): Promise<ApiResult<string[]>> {
  const service = createMemoryService(client);
  const memories = await service.retrieve(userId, query);
  if (memories.error) return { data: null, error: memories.error };
  return {
    data: memories.data.map(
      (memory) =>
        `[${memory.category}${memory.verified ? '' : ', unconfirmed'}] ${memory.content}`,
    ),
    error: null,
  };
}
