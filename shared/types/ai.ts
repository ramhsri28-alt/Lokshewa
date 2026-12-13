import type {
  AI_ERROR_KINDS,
  AI_MEMORY_CATEGORIES,
  AI_MEMORY_STATUSES,
  AI_SOURCE_TYPES,
} from '../constants/ai';

/** Normalised AI failure. Never a vendor response body. */
export type AiErrorKind = (typeof AI_ERROR_KINDS)[number];

export type AiMemoryCategory = (typeof AI_MEMORY_CATEGORIES)[number];

export type AiMemoryStatus = (typeof AI_MEMORY_STATUSES)[number];

export type AiSourceType = (typeof AI_SOURCE_TYPES)[number];

export type AiRole = 'system' | 'user' | 'assistant';

/** A chat turn sent to a provider. */
export interface AiPromptMessage {
  role: AiRole;
  content: string;
}

export interface AiTokenUsage {
  promptTokens: number | null;
  completionTokens: number | null;
}

/** A provider answer, already normalised. */
export interface AiGeneratedText {
  text: string;
  provider: string;
  model: string | null;
  usage: AiTokenUsage;
  finishReason: string | null;
  /** A mock answer is a local test fixture. It is never a real AI answer. */
  isMock: boolean;
}

/**
 * One retrieved source. A reference is `verified` only when the app read the
 * row itself. A page number is present only when the page row exists.
 */
export interface RetrievedSource {
  sourceType: AiSourceType;
  sourceId: string;
  documentId: string | null;
  documentTitle: string | null;
  pageNumber: number | null;
  noteId: string | null;
  questionId: string | null;
  memoryId: string | null;
  excerpt: string;
  score: number;
  /** True when the app read this row itself. False for anything inferred. */
  verified: boolean;
  /** Row state the prompt must respect: approved note, draft note, submitted result. */
  reviewState: string | null;
}

export interface AiConversation {
  id: string;
  userId: string;
  title: string;
  status: 'active' | 'archived';
  provider: string | null;
  model: string | null;
  lastMessageAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiCitation {
  id: string;
  messageId: string;
  sourceType: AiSourceType;
  documentId: string | null;
  pageNumber: number | null;
  noteId: string | null;
  questionId: string | null;
  memoryId: string | null;
  excerpt: string | null;
  verified: boolean;
  createdAt: string;
}

export interface AiStoredMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  provider: string | null;
  model: string | null;
  isMock: boolean;
  finishReason: string | null;
  errorKind: AiErrorKind | null;
  promptTokens: number | null;
  completionTokens: number | null;
  createdAt: string;
  citations: AiCitation[];
}

export interface AiMemory {
  id: string;
  userId: string;
  category: AiMemoryCategory;
  content: string;
  confidence: number | null;
  /** False until the user confirms it. An AI statement is not a fact. */
  verified: boolean;
  status: AiMemoryStatus;
  sourceReference: string | null;
  sourceDocumentId: string | null;
  lastConfirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The result of one answered chat turn. */
export interface AiAnswer {
  conversationId: string;
  message: AiStoredMessage;
  sources: RetrievedSource[];
  /** Problems the user must know about, for example a dropped page number. */
  warnings: string[];
  provider: {
    id: string;
    model: string | null;
    isMock: boolean;
    fallbackUsed: boolean;
  };
}

/** A provider-independent storage object reference. */
export interface StorageObjectRef {
  ownerId: string;
  /** Stable object key inside the owner folder. */
  key: string;
  contentType?: string | null;
  sizeBytes?: number | null;
}

export interface StorageAccess {
  url: string;
  expiresAt: string;
}

/** A generated practice question. It stays out of the official bank. */
export interface AiDraftQuestion {
  id: string;
  userId: string;
  documentId: string | null;
  pageNumbers: number[];
  stem: string;
  options: { position: number; text: string }[];
  correctPositions: number[];
  explanation: string | null;
  status: 'draft' | 'approved' | 'rejected';
  origin: 'ai_generated';
  provider: string;
  model: string | null;
  createdAt: string;
  updatedAt: string;
}
