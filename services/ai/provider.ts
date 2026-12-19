import type { ApiResult } from '../../shared/types/api';
import type { AiErrorKind, AiGeneratedText, AiPromptMessage } from '../../shared/types/ai';

/**
 * The one AI provider surface for the study companion.
 *
 * Rules kept here:
 * - A caller names a capability, never a vendor.
 * - A vendor error is normalised to `AiErrorKind`. No vendor payload leaves.
 * - No key is read, held or logged in this file.
 * - A mock adapter reports `isMock`, so its text is never shown as a real answer.
 */

export interface AiImageInput {
  mimeType: string;
  base64: string;
}

export interface AiGenerateRequest {
  model: string;
  messages: readonly AiPromptMessage[];
  maxOutputTokens: number;
  temperature?: number;
  timeoutMs: number;
  /** Optional images attached to the last user turn (vision models). */
  images?: readonly AiImageInput[];
  /** Injectable for tests. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
}

export interface AiProvider {
  readonly id: string;
  /** A local fixture answers this. It must never be shown as real AI output. */
  readonly isMock: boolean;
  readonly label: string;
  isConfigured(): boolean;
  generate(request: AiGenerateRequest): Promise<ApiResult<AiGeneratedText>>;
}

const RETRYABLE_KINDS: readonly AiErrorKind[] = ['timeout', 'network', 'rate_limit'];

export class AiProviderError extends Error {
  readonly kind: AiErrorKind;
  readonly providerId: string;

  constructor(kind: AiErrorKind, message: string, providerId: string) {
    super(message);
    this.name = 'AiProviderError';
    this.kind = kind;
    this.providerId = providerId;
  }

  get retryable(): boolean {
    return RETRYABLE_KINDS.includes(this.kind);
  }
}

/** Map an HTTP status to a normalised kind. No body text is copied. */
export function kindForStatus(status: number): AiErrorKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 408) return 'timeout';
  if (status === 429) return 'rate_limit';
  if (status === 402) return 'quota';
  if (status >= 400 && status < 500) return 'bad_request';
  if (status >= 500) return 'network';
  return 'unknown';
}

export function messageForKind(kind: AiErrorKind): string {
  switch (kind) {
    case 'timeout':
      return 'The AI provider did not answer in time. Nothing was saved as an answer.';
    case 'rate_limit':
      return 'The AI provider is rate limited right now. Try again in a moment.';
    case 'quota':
      return 'The AI provider quota is used up.';
    case 'auth':
      return 'The AI provider rejected its credentials. Check the server configuration.';
    case 'bad_request':
      return 'The AI provider rejected the request.';
    case 'network':
      return 'The AI provider could not be reached.';
    case 'provider_not_configured':
      return 'No AI provider is configured. Set the provider variables on the server to enable the study companion.';
    default:
      return 'The AI provider failed for an unknown reason.';
  }
}

/** Read a response body as JSON without throwing on an empty or broken body. */
export async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function countOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

/** Reject with a normalised error. `timeout` comes from the abort signal. */
export function normaliseFetchFailure(error: unknown, providerId: string): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (error instanceof Error && error.name === 'AbortError') {
    return new AiProviderError('timeout', 'The AI provider did not answer in time.', providerId);
  }
  return new AiProviderError('network', 'The AI provider could not be reached.', providerId);
}
