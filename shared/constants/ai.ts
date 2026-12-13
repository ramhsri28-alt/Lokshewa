/**
 * Fixed values for the Stage 5 AI study companion.
 * No dependencies. Limits and states only, never study content.
 */

export const AI_MESSAGE_ROLES = ['user', 'assistant'] as const;

export const AI_CONVERSATION_STATUSES = ['active', 'archived'] as const;

export const AI_MEMORY_CATEGORIES = [
  'conversation_summary',
  'learning_preference',
  'learning_progress',
  'weak_topic',
  'recurring_mistake',
  'revision_history',
] as const;

export const AI_MEMORY_STATUSES = ['active', 'archived', 'deleted'] as const;

export const AI_SOURCE_TYPES = [
  'document_page',
  'study_note',
  'question',
  'examination_result',
  'memory',
] as const;

/** Normalised provider failures. A vendor payload never reaches a caller. */
export const AI_ERROR_KINDS = [
  'provider_not_configured',
  'timeout',
  'rate_limit',
  'quota',
  'auth',
  'bad_request',
  'network',
  'unknown',
] as const;

export const AI_MEMORY_CATEGORY_LABELS: Record<(typeof AI_MEMORY_CATEGORIES)[number], string> = {
  conversation_summary: 'Conversation summary',
  learning_preference: 'Learning preference',
  learning_progress: 'Learning progress',
  weak_topic: 'Weak topic',
  recurring_mistake: 'Repeated mistake',
  revision_history: 'Revision history',
};

export const AI_LIMITS = {
  /** One chat message. Long input is refused, never cut silently. */
  messageMaxLength: 2000,
  /** Stored answer text. */
  answerMaxLength: 8000,
  /** Characters of retrieved source text handed to a provider. */
  contextMaxChars: 8000,
  /** Sources kept for one answer. */
  maxSourcesPerAnswer: 8,
  /** Memories read for one answer. */
  maxMemoriesPerAnswer: 12,
  /** Stored AI memory. */
  memoryMaxLength: 2000,
  /** Free-text source reference kept with a memory. */
  memoryReferenceMaxLength: 500,
  /** One retrieved excerpt. */
  excerptMaxLength: 500,
  /** A conversation title is derived from its first message. */
  titleMaxLength: 80,
  /** Default provider timeout. */
  providerTimeoutMs: 20_000,
  /** Retries per provider for timeout or network failures only. */
  providerRetries: 1,
  /** Answers one user may request in a minute. Best effort, per process. */
  requestsPerMinute: 10,
  /** Output tokens requested from a provider. */
  maxOutputTokens: 800,
  /** Stored generated questions per request. */
  generatedQuestionsMax: 5,
} as const;
