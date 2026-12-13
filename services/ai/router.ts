import type { ApiError, ApiErrorCode, ApiResult } from '../../shared/types/api';
import type { AiErrorKind, AiGeneratedText, AiPromptMessage, AiTokenUsage } from '../../shared/types/ai';
import { describeAiConfig, parseAiConfig, type AiConfig } from './config';
import {
  AiProviderError,
  messageForKind,
  type AiGenerateRequest,
  type AiProvider,
} from './provider';
import { createMockProvider } from './providers/mock';
import { createOllamaProvider } from './providers/ollama';
import { createOpenAiCompatibleProvider } from './providers/openai-compatible';

/**
 * Provider router.
 *
 * It names a capability, not a vendor. It applies a timeout, a small retry on
 * timeout or a dropped connection, then a fallback. It applies a per-user rate
 * limit. Every failure is normalised, and logging never holds prompt text.
 */

export interface AiRouterRequest {
  userId: string;
  messages: readonly AiPromptMessage[];
  maxOutputTokens?: number;
  temperature?: number;
}

export interface AiProviderAttempt {
  provider: string;
  errorKind: AiErrorKind | null;
  durationMs: number;
}

export interface AiRouterResult {
  text: string;
  provider: string;
  model: string | null;
  usage: AiTokenUsage;
  finishReason: string | null;
  isMock: boolean;
  fallbackUsed: boolean;
  attempts: AiProviderAttempt[];
}

export interface AiLogEvent {
  event: 'ai_provider_attempt';
  provider: string;
  model: string | null;
  attempt: number;
  outcome: 'ok' | 'error';
  errorKind: AiErrorKind | null;
  durationMs: number;
}

export interface AiRouter {
  config: AiConfig;
  providers: readonly AiProvider[];
  generate(request: AiRouterRequest): Promise<ApiResult<AiRouterResult>>;
  describe(): ReturnType<typeof describeAiConfig>;
}

export interface AiRouterOptions {
  providers?: readonly AiProvider[];
  log?: (event: AiLogEvent) => void;
  now?: () => number;
  fetchImpl?: typeof fetch;
  /** Defaults to a process-local store. A shared store can be injected. */
  rateLimitStore?: RateLimitStore;
}

/** Build the adapters for the configured providers. No key is read elsewhere. */
export function createProvidersForConfig(config: AiConfig): AiProvider[] {
  const all = config.primary ? [config.primary, ...config.fallbacks] : [];
  return all.map((settings) => {
    if (settings.id === 'mock') return createMockProvider();
    if (settings.id === 'ollama') {
      return createOllamaProvider({ baseUrl: settings.baseUrl ?? '', apiKey: settings.apiKey });
    }
    return createOpenAiCompatibleProvider({
      baseUrl: settings.baseUrl ?? '',
      apiKey: settings.apiKey ?? '',
    });
  });
}

export interface RateLimitDecision {
  allowed: boolean;
  /** Requests left in the current window. */
  remaining: number;
  /** When the window ends, as a millisecond timestamp. */
  resetAt: number;
}

/**
 * The rate-limit surface a router uses.
 *
 * The default store is process memory. That is correct for one long-running
 * server process and NOT a shared limit: a serverless host runs many instances,
 * each with its own memory, so a user gets `limit` requests per instance per
 * minute. A correct shared limit needs a store backed by a shared service (for
 * example a Postgres table or a Redis counter). Such a store implements this
 * interface and is passed as `rateLimitStore`; no router code changes. A store
 * may answer asynchronously.
 */
export interface RateLimitStore {
  consume(
    key: string,
    options: { limit: number; windowMs: number },
  ): RateLimitDecision | Promise<RateLimitDecision>;
}

/** A store that answers at once, so a caller can read the decision directly. */
export interface SynchronousRateLimitStore extends RateLimitStore {
  consume(
    key: string,
    options: { limit: number; windowMs: number },
  ): RateLimitDecision;
}

/** A small fixed-window limiter. Per process, best effort, never a security control. */
export function createMemoryRateLimitStore(
  options: { now?: () => number } = {},
): SynchronousRateLimitStore {
  const hits = new Map<string, number[]>();
  const now = options.now ?? (() => Date.now());

  return {
    consume(key, { limit, windowMs }) {
      const at = now();
      const recent = (hits.get(key) ?? []).filter((time) => at - time < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { allowed: false, remaining: 0, resetAt: (recent[0] ?? at) + windowMs };
      }
      recent.push(at);
      hits.set(key, recent);
      return { allowed: true, remaining: Math.max(0, limit - recent.length), resetAt: at + windowMs };
    },
  };
}

/** Boolean wrapper kept for callers that only need the decision. */
export function createUserRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): (key: string) => boolean {
  const store = createMemoryRateLimitStore({ now: options.now });
  return (key: string) =>
    store.consume(key, { limit: options.limit, windowMs: options.windowMs }).allowed;
}

function errorCodeFor(kind: AiErrorKind): ApiErrorCode {
  if (kind === 'timeout') return 'ai_timeout';
  if (kind === 'rate_limit' || kind === 'quota') return 'rate_limited';
  if (kind === 'provider_not_configured') return 'provider_not_configured';
  if (kind === 'bad_request') return 'invalid_input';
  return 'provider_unavailable';
}

function toApiError(kind: AiErrorKind): ApiError {
  return { code: errorCodeFor(kind), message: messageForKind(kind) };
}

export function createAiRouter(config: AiConfig, options: AiRouterOptions = {}): AiRouter {
  const providers = options.providers ?? createProvidersForConfig(config);
  const usable = providers.filter((provider) => provider.isConfigured());
  const log = options.log ?? (() => undefined);
  const now = options.now ?? (() => Date.now());
  const rateLimitStore = options.rateLimitStore ?? createMemoryRateLimitStore({ now });

  return {
    config,
    providers: usable,
    describe: () => describeAiConfig(config),

    async generate(request: AiRouterRequest): Promise<ApiResult<AiRouterResult>> {
      if (!config.enabled || usable.length === 0) {
        return { data: null, error: toApiError('provider_not_configured') };
      }
      const decision = await rateLimitStore.consume(request.userId, {
        limit: config.requestsPerMinute,
        windowMs: 60_000,
      });
      if (!decision.allowed) {
        return {
          data: null,
          error: {
            code: 'rate_limited',
            message: 'Too many AI requests. Wait a minute and try again.',
          },
        };
      }

      const attempts: AiProviderAttempt[] = [];
      let lastKind: AiErrorKind = 'provider_not_configured';

      for (const [providerIndex, provider] of usable.entries()) {
        const model =
          provider.id === config.primary?.id
            ? (config.primary?.model ?? '')
            : (config.fallbacks.find((row) => row.id === provider.id)?.model ?? '');
        const maxAttempts = 1 + (provider.isMock ? 0 : config.retries);

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          const attemptStartedAt = now();
          const generateRequest: AiGenerateRequest = {
            model,
            messages: request.messages,
            maxOutputTokens: request.maxOutputTokens ?? config.maxOutputTokens,
            temperature: request.temperature,
            timeoutMs: config.timeoutMs,
            fetchImpl: options.fetchImpl,
          };
          try {
            const result = await provider.generate(generateRequest);
            if (result.error) {
              throw new AiProviderError('unknown', result.error.message, provider.id);
            }
            const answer = result.data as AiGeneratedText;
            const durationMs = now() - attemptStartedAt;
            attempts.push({ provider: provider.id, errorKind: null, durationMs });
            log({
              event: 'ai_provider_attempt',
              provider: provider.id,
              model: answer.model,
              attempt,
              outcome: 'ok',
              errorKind: null,
              durationMs,
            });
            return {
              data: {
                text: answer.text,
                provider: answer.provider,
                model: answer.model,
                usage: answer.usage,
                finishReason: answer.finishReason,
                isMock: provider.isMock,
                fallbackUsed: providerIndex > 0,
                attempts,
              },
              error: null,
            };
          } catch (error) {
            const providerError =
              error instanceof AiProviderError
                ? error
                : new AiProviderError('unknown', 'The provider failed.', provider.id);
            lastKind = providerError.kind;
            const durationMs = now() - attemptStartedAt;
            log({
              event: 'ai_provider_attempt',
              provider: provider.id,
              model,
              attempt,
              outcome: 'error',
              errorKind: providerError.kind,
              durationMs,
            });
            const lastAttempt = attempt >= maxAttempts;
            if (lastAttempt || !providerError.retryable) {
              attempts.push({ provider: provider.id, errorKind: providerError.kind, durationMs });
              break;
            }
          }
        }
      }

      return { data: null, error: toApiError(lastKind) };
    },
  };
}

/** A router with nothing configured. Development falls back to the mock provider. */
export function createDefaultAiRouter(
  source: Record<string, string | undefined> = process.env,
  options: AiRouterOptions = {},
): AiRouter {
  return createAiRouter(parseAiConfig(source), options);
}

let sharedRouter: AiRouter | null = null;

/**
 * One router for the running server process, so the per-user rate limit covers
 * more than a single request. Tests build their own router instead.
 */
export function getSharedAiRouter(): AiRouter {
  sharedRouter ??= createDefaultAiRouter();
  return sharedRouter;
}
