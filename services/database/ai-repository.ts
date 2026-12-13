import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from '../../shared/types/api';
import type {
  AiCitation,
  AiConversation,
  AiDraftQuestion,
  AiErrorKind,
  AiMemory,
  AiMemoryCategory,
  AiMemoryStatus,
  AiSourceType,
  AiStoredMessage,
} from '../../shared/types/ai';
import { mapDatabaseError } from './errors';

/**
 * AI conversation, citation, memory and draft-question rows.
 *
 * Every query filters on the signed-in user, in addition to row-level security.
 * A child row (message, citation) is fetched only through a conversation the
 * caller owns.
 */

const CONVERSATION_COLUMNS =
  'id, user_id, title, status, provider, model, last_message_at, created_at, updated_at';

const MESSAGE_COLUMNS =
  'id, conversation_id, user_id, role, content, provider, model, is_mock, finish_reason, error_kind, prompt_tokens, completion_tokens, created_at';

const CITATION_COLUMNS =
  'id, message_id, source_type, document_id, page_number, note_id, question_id, memory_id, excerpt, verified, created_at';

const MEMORY_COLUMNS =
  'id, user_id, category, content, confidence, verified, status, source_reference, source_document_id, last_confirmed_at, created_at, updated_at';

const DRAFT_COLUMNS =
  'id, user_id, document_id, page_numbers, stem, options, correct_positions, explanation, status, origin, provider, model, created_at, updated_at';

interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  status: string;
  provider: string | null;
  model: string | null;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: string;
  content: string;
  provider: string | null;
  model: string | null;
  is_mock: boolean;
  finish_reason: string | null;
  error_kind: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  created_at: string;
}

interface CitationRow {
  id: string;
  message_id: string;
  source_type: string;
  document_id: string | null;
  page_number: number | null;
  note_id: string | null;
  question_id: string | null;
  memory_id: string | null;
  excerpt: string | null;
  verified: boolean;
  created_at: string;
}

interface MemoryRow {
  id: string;
  user_id: string;
  category: string;
  content: string;
  confidence: number | string | null;
  verified: boolean;
  status: string;
  source_reference: string | null;
  source_document_id: string | null;
  last_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DraftRow {
  id: string;
  user_id: string;
  document_id: string | null;
  page_numbers: number[] | null;
  stem: string;
  options: unknown;
  correct_positions: number[] | null;
  explanation: string | null;
  status: string;
  origin: string;
  provider: string;
  model: string | null;
  created_at: string;
  updated_at: string;
}

function toNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toConversation(row: ConversationRow): AiConversation {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    status: row.status as AiConversation['status'],
    provider: row.provider,
    model: row.model,
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toCitation(row: CitationRow): AiCitation {
  return {
    id: row.id,
    messageId: row.message_id,
    sourceType: row.source_type as AiSourceType,
    documentId: row.document_id,
    pageNumber: row.page_number,
    noteId: row.note_id,
    questionId: row.question_id,
    memoryId: row.memory_id,
    excerpt: row.excerpt,
    verified: row.verified,
    createdAt: row.created_at,
  };
}

export function toMessage(row: MessageRow, citations: AiCitation[] = []): AiStoredMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userId: row.user_id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    provider: row.provider,
    model: row.model,
    isMock: row.is_mock,
    finishReason: row.finish_reason,
    errorKind: (row.error_kind as AiErrorKind | null) ?? null,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    createdAt: row.created_at,
    citations,
  };
}

export function toMemory(row: MemoryRow): AiMemory {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category as AiMemoryCategory,
    content: row.content,
    confidence: toNumber(row.confidence),
    verified: row.verified,
    status: row.status as AiMemoryStatus,
    sourceReference: row.source_reference,
    sourceDocumentId: row.source_document_id,
    lastConfirmedAt: row.last_confirmed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDraft(row: DraftRow): AiDraftQuestion {
  const options = Array.isArray(row.options)
    ? (row.options as { position?: unknown; text?: unknown }[])
        .map((option, index) => ({
          position: typeof option.position === 'number' ? option.position : index + 1,
          text: typeof option.text === 'string' ? option.text : '',
        }))
        .filter((option) => option.text.length > 0)
    : [];
  return {
    id: row.id,
    userId: row.user_id,
    documentId: row.document_id,
    pageNumbers: row.page_numbers ?? [],
    stem: row.stem,
    options,
    correctPositions: row.correct_positions ?? [],
    explanation: row.explanation,
    status: row.status === 'approved' || row.status === 'rejected' ? row.status : 'draft',
    origin: 'ai_generated',
    provider: row.provider,
    model: row.model,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---- Conversations --------------------------------------------------------

export async function listConversationsForUser(
  client: SupabaseClient,
  userId: string,
  limit = 20,
): Promise<ApiResult<AiConversation[]>> {
  const { data, error } = await client
    .from('ai_conversations')
    .select(CONVERSATION_COLUMNS)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  const rows = (data as ConversationRow[] | null) ?? [];
  return { data: rows.map(toConversation).slice(0, limit), error: null };
}

export async function getConversationForUser(
  client: SupabaseClient,
  userId: string,
  conversationId: string,
): Promise<ApiResult<AiConversation | null>> {
  const { data, error } = await client
    .from('ai_conversations')
    .select(CONVERSATION_COLUMNS)
    .eq('id', conversationId)
    .eq('user_id', userId)
    .maybeSingle<ConversationRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toConversation(data) : null, error: null };
}

export async function insertConversation(
  client: SupabaseClient,
  values: { userId: string; title: string },
): Promise<ApiResult<AiConversation>> {
  const { data, error } = await client
    .from('ai_conversations')
    .insert({
      user_id: values.userId,
      title: values.title,
      status: 'active',
    })
    .select(CONVERSATION_COLUMNS)
    .single<ConversationRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toConversation(data), error: null };
}

export interface ConversationPatch {
  title?: string;
  status?: 'active' | 'archived';
  provider?: string | null;
  model?: string | null;
  lastMessageAt?: string | null;
}

export async function updateConversationRow(
  client: SupabaseClient,
  userId: string,
  conversationId: string,
  patch: ConversationPatch,
): Promise<ApiResult<AiConversation>> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.provider !== undefined) row.provider = patch.provider;
  if (patch.model !== undefined) row.model = patch.model;
  if (patch.lastMessageAt !== undefined) row.last_message_at = patch.lastMessageAt;
  if (Object.keys(row).length === 0) {
    return { data: null, error: { code: 'invalid_input', message: 'Nothing to change.' } };
  }
  const { data, error } = await client
    .from('ai_conversations')
    .update(row)
    .eq('id', conversationId)
    .eq('user_id', userId)
    .select(CONVERSATION_COLUMNS)
    .single<ConversationRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toConversation(data), error: null };
}

export async function deleteConversationRow(
  client: SupabaseClient,
  userId: string,
  conversationId: string,
): Promise<ApiResult<{ id: string }>> {
  const { error } = await client
    .from('ai_conversations')
    .delete()
    .eq('id', conversationId)
    .eq('user_id', userId);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: { id: conversationId }, error: null };
}

// ---- Messages and citations ----------------------------------------------

export async function listMessagesForConversation(
  client: SupabaseClient,
  conversationId: string,
  limit = 200,
): Promise<ApiResult<AiStoredMessage[]>> {
  const { data, error } = await client
    .from('ai_messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) return { data: null, error: mapDatabaseError(error) };
  const rows = ((data as MessageRow[] | null) ?? []).slice(-limit);
  if (rows.length === 0) return { data: [], error: null };

  const citations = await listCitationsForMessages(
    client,
    rows.map((row) => row.id),
  );
  if (citations.error) return { data: null, error: citations.error };
  const byMessage = new Map<string, AiCitation[]>();
  for (const citation of citations.data) {
    const list = byMessage.get(citation.messageId) ?? [];
    list.push(citation);
    byMessage.set(citation.messageId, list);
  }
  return {
    data: rows.map((row) => toMessage(row, byMessage.get(row.id) ?? [])),
    error: null,
  };
}

export async function insertMessage(
  client: SupabaseClient,
  values: {
    conversationId: string;
    userId: string;
    role: 'user' | 'assistant';
    content: string;
    provider?: string | null;
    model?: string | null;
    isMock?: boolean;
    finishReason?: string | null;
    errorKind?: AiErrorKind | null;
    promptTokens?: number | null;
    completionTokens?: number | null;
  },
): Promise<ApiResult<AiStoredMessage>> {
  const { data, error } = await client
    .from('ai_messages')
    .insert({
      conversation_id: values.conversationId,
      user_id: values.userId,
      role: values.role,
      content: values.content,
      provider: values.provider ?? null,
      model: values.model ?? null,
      is_mock: values.isMock ?? false,
      finish_reason: values.finishReason ?? null,
      error_kind: values.errorKind ?? null,
      prompt_tokens: values.promptTokens ?? null,
      completion_tokens: values.completionTokens ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single<MessageRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toMessage(data), error: null };
}

export async function listCitationsForMessages(
  client: SupabaseClient,
  messageIds: readonly string[],
): Promise<ApiResult<AiCitation[]>> {
  if (messageIds.length === 0) return { data: [], error: null };
  const { data, error } = await client
    .from('ai_message_citations')
    .select(CITATION_COLUMNS)
    .in('message_id', [...messageIds]);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as CitationRow[] | null) ?? []).map(toCitation), error: null };
}

export interface NewCitationValues {
  messageId: string;
  sourceType: AiSourceType;
  documentId: string | null;
  pageNumber: number | null;
  noteId: string | null;
  questionId: string | null;
  memoryId: string | null;
  excerpt: string | null;
  verified: boolean;
}

export async function insertCitations(
  client: SupabaseClient,
  citations: readonly NewCitationValues[],
): Promise<ApiResult<AiCitation[]>> {
  if (citations.length === 0) return { data: [], error: null };
  const rows = citations.map((citation) => ({
    message_id: citation.messageId,
    source_type: citation.sourceType,
    document_id: citation.documentId,
    page_number: citation.pageNumber,
    note_id: citation.noteId,
    question_id: citation.questionId,
    memory_id: citation.memoryId,
    excerpt: citation.excerpt,
    verified: citation.verified,
  }));
  const { data, error } = await client
    .from('ai_message_citations')
    .insert(rows)
    .select(CITATION_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as CitationRow[] | null) ?? []).map(toCitation), error: null };
}

// ---- Memories -------------------------------------------------------------

export async function listMemoriesForUser(
  client: SupabaseClient,
  userId: string,
  filter: { category?: AiMemoryCategory; status?: AiMemoryStatus } = {},
): Promise<ApiResult<AiMemory[]>> {
  let query = client.from('ai_memories').select(MEMORY_COLUMNS).eq('user_id', userId);
  if (filter.category) query = query.eq('category', filter.category);
  if (filter.status) query = query.eq('status', filter.status);
  const { data, error } = await query.order('updated_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as MemoryRow[] | null) ?? []).map(toMemory), error: null };
}

export async function getMemoryForUser(
  client: SupabaseClient,
  userId: string,
  memoryId: string,
): Promise<ApiResult<AiMemory | null>> {
  const { data, error } = await client
    .from('ai_memories')
    .select(MEMORY_COLUMNS)
    .eq('id', memoryId)
    .eq('user_id', userId)
    .maybeSingle<MemoryRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toMemory(data) : null, error: null };
}

export async function findActiveMemory(
  client: SupabaseClient,
  userId: string,
  category: AiMemoryCategory,
  contentKey: string,
): Promise<ApiResult<AiMemory | null>> {
  const { data, error } = await client
    .from('ai_memories')
    .select(MEMORY_COLUMNS)
    .eq('user_id', userId)
    .eq('category', category)
    .eq('content_key', contentKey)
    .eq('status', 'active')
    .maybeSingle<MemoryRow>();
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: data ? toMemory(data) : null, error: null };
}

export interface NewMemoryValues {
  userId: string;
  category: AiMemoryCategory;
  content: string;
  contentKey: string;
  confidence: number | null;
  verified: boolean;
  sourceReference: string | null;
  sourceDocumentId: string | null;
}

export async function insertMemory(
  client: SupabaseClient,
  values: NewMemoryValues,
): Promise<ApiResult<AiMemory>> {
  const { data, error } = await client
    .from('ai_memories')
    .insert({
      user_id: values.userId,
      category: values.category,
      content: values.content,
      content_key: values.contentKey,
      confidence: values.confidence,
      verified: values.verified,
      status: 'active',
      source_reference: values.sourceReference,
      source_document_id: values.sourceDocumentId,
      last_confirmed_at: new Date().toISOString(),
    })
    .select(MEMORY_COLUMNS)
    .single<MemoryRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toMemory(data), error: null };
}

export interface MemoryPatch {
  content?: string;
  contentKey?: string;
  confidence?: number | null;
  verified?: boolean;
  status?: AiMemoryStatus;
  sourceReference?: string | null;
  lastConfirmedAt?: string | null;
}

export async function updateMemoryRow(
  client: SupabaseClient,
  userId: string,
  memoryId: string,
  patch: MemoryPatch,
): Promise<ApiResult<AiMemory>> {
  const row: Record<string, unknown> = {};
  if (patch.content !== undefined) row.content = patch.content;
  if (patch.contentKey !== undefined) row.content_key = patch.contentKey;
  if (patch.confidence !== undefined) row.confidence = patch.confidence;
  if (patch.verified !== undefined) row.verified = patch.verified;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.sourceReference !== undefined) row.source_reference = patch.sourceReference;
  if (patch.lastConfirmedAt !== undefined) row.last_confirmed_at = patch.lastConfirmedAt;
  if (Object.keys(row).length === 0) {
    return { data: null, error: { code: 'invalid_input', message: 'Nothing to change.' } };
  }
  const { data, error } = await client
    .from('ai_memories')
    .update(row)
    .eq('id', memoryId)
    .eq('user_id', userId)
    .select(MEMORY_COLUMNS)
    .single<MemoryRow>();
  if (error || !data) return { data: null, error: mapDatabaseError(error ?? { code: 'PGRST116' }) };
  return { data: toMemory(data), error: null };
}

// ---- AI-generated draft questions ----------------------------------------

export interface NewDraftQuestionValues {
  userId: string;
  documentId: string | null;
  pageNumbers: number[];
  stem: string;
  options: { position: number; text: string }[];
  correctPositions: number[];
  explanation: string | null;
  provider: string;
  model: string | null;
}

export async function insertDraftQuestions(
  client: SupabaseClient,
  values: readonly NewDraftQuestionValues[],
): Promise<ApiResult<AiDraftQuestion[]>> {
  if (values.length === 0) return { data: [], error: null };
  const rows = values.map((value) => ({
    user_id: value.userId,
    document_id: value.documentId,
    page_numbers: value.pageNumbers,
    stem: value.stem,
    options: value.options,
    correct_positions: value.correctPositions,
    explanation: value.explanation,
    status: 'draft',
    origin: 'ai_generated',
    provider: value.provider,
    model: value.model,
  }));
  const { data, error } = await client.from('ai_generated_questions').insert(rows).select(DRAFT_COLUMNS);
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as DraftRow[] | null) ?? []).map(toDraft), error: null };
}

export async function listDraftQuestions(
  client: SupabaseClient,
  userId: string,
): Promise<ApiResult<AiDraftQuestion[]>> {
  const { data, error } = await client
    .from('ai_generated_questions')
    .select(DRAFT_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return { data: null, error: mapDatabaseError(error) };
  return { data: ((data as DraftRow[] | null) ?? []).map(toDraft), error: null };
}
