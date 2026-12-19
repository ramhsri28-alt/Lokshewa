import type { ApiError, ApiErrorCode, ApiResult } from '../../shared/types/api';
import type { AiErrorKind, AiGeneratedText, AiPromptMessage, AiTokenUsage } from '../../shared/types/ai';
import { describeAiConfig, parseAiConfig, type AiConfig } from './config';
import {
  createMemoryRateLimitStore,
  createSupabaseRateLimitStore,
  RateLimitStoreError,
  type RateLimitStore,
} from './rate-limit';
import {
  AiProviderError,
  messageForKind,
  type AiGenerateRequest,
  type AiImageInput,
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
  images?: readonly AiImageInput[];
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
  rateLimitStore: RateLimitStore;
  generate(request: AiRouterRequest): Promise<ApiResult<AiRouterResult>>;
  describe(): ReturnType<typeof describeAiConfig>;
}

export interface AiRouterOptions {
  providers?: readonly AiProvider[];
  log?: (event: AiLogEvent) => void;
  now?: () => number;
  fetchImpl?: typeof fetch;
  /**
   * The store to use when the caller does not inject one.
   * `memory` is for tests and one long-running server only. `supabase`
   * needs a client per request, so the web layer builds a router per
   * request with `createRequestAiRouter`. A store failure is refused as
   * `server_error`; it never counts as allowed.
   */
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

/**
 * Re-exported so existing imports from `./router` keep working.
 * The definitions now live in `./rate-limit`.
 */
export {
  createMemoryRateLimitStore,
  createSupabaseRateLimitStore,
  createUserRateLimiter,
  RateLimitStoreError,
  type RateLimitDecision,
  type RateLimitStore,
  type SupabaseRateLimitStoreOptions,
  type SynchronousRateLimitStore,
} from './rate-limit';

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
    rateLimitStore,
    describe: () => describeAiConfig(config),

    async generate(request: AiRouterRequest): Promise<ApiResult<AiRouterResult>> {
      if (!config.enabled || usable.length === 0) {
        return { data: null, error: toApiError('provider_not_configured') };
      }
      let decision;
      try {
        decision = await rateLimitStore.consume(request.userId, {
          limit: config.requestsPerMinute,
          windowMs: 60_000,
        });
      } catch (error) {
        if (error instanceof RateLimitStoreError) {
          // A shared store that cannot be reached refuses the request. It must
          // never silently allow the request, and it must never fall back to a
          // weaker local count without saying so.
          return {
            data: null,
            error: {
              code: 'server_error',
              message: 'The request limit could not be checked. Try again in a moment.',
            },
          };
        }
        throw error;
      }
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
      let lastMessage: string | null = null;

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
            images: request.images,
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
            lastMessage = providerError.message;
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

      const fallbackMessage = messageForKind(lastKind);
      // Never copy a provider message that may contain a secret (for example a
      // bearer token or an API key). Only the safe, vendor-supplied reason is
      // shown, such as "wrong key" or "unknown model".
      const safeMessage =
        lastMessage && !/bearer|sk-|api[_ -]?key\s*[:=]/i.test(lastMessage)
          ? lastMessage
          : null;
      return {
        data: null,
        error: {
          code: errorCodeFor(lastKind),
          message: safeMessage && safeMessage.trim().length > 0 ? safeMessage : fallbackMessage,
        },
      };
    },
  };
}

/**
 * A router with nothing configured. Development falls back to the mock provider.
 *
 * The default store follows `AI_RATE_LIMIT_STORE`: `memory` for tests and one
 * long-running server, `supabase` for a shared count across instances. The
 * Supabase store here has no request client, so any request on this router with
 * the Supabase store is refused, not allowed. Request routes must pass the
 * signed-in client (see `createRequestAiRouter`).
 */
export function createDefaultAiRouter(
  source: Record<string, string | undefined> = process.env,
  options: AiRouterOptions = {},
): AiRouter {
  const config = parseAiConfig(source);
  if (!options.rateLimitStore && config.rateLimitStoreKind === 'supabase') {
    const unavailable: RateLimitStore = {
      kind: 'supabase',
      shared: true,
      consume() {
        throw new RateLimitStoreError(
          'The shared rate limit needs the signed-in request client.',
        );
      },
    };
    return createAiRouter(config, { ...options, rateLimitStore: unavailable });
  }
  return createAiRouter(config, options);
}

let sharedRouter: AiRouter | null = null;

/**
 * One router per server process, for the `/ai` page status only.
 * Request routes must use `createRequestAiRouter` so the shared limit runs
 * as the signed-in user. Tests build their own router.
 */
export function getSharedAiRouter(): AiRouter {
  sharedRouter ??= createDefaultAiRouter();
  return sharedRouter;
}

/**
 * A router for one signed-in request.
 *
 * The shared store gets a factory that returns the request's own client, so
 * the counter runs as that user and the database refuses any other id. With
 * `AI_RATE_LIMIT_STORE=memory` the store is process memory and the refusal on
 * failure still applies.
 */
export function createRequestAiRouter(options: {
  getClient: () => Promise<import('@supabase/supabase-js').SupabaseClient> | import('@supabase/supabase-js').SupabaseClient;
  source?: Record<string, string | undefined>;
  providers?: AiRouterOptions['providers'];
  log?: AiRouterOptions['log'];
  fetchImpl?: AiRouterOptions['fetchImpl'];
}): AiRouter {
  const config = parseAiConfig(options.source ?? process.env);
  const rateLimitStore =
    config.rateLimitStoreKind === 'supabase'
      ? createSupabaseRateLimitStore({ getClient: options.getClient })
      : createMemoryRateLimitStore();
  return createAiRouter(config, {
    providers: options.providers,
    log: options.log,
    fetchImpl: options.fetchImpl,
    rateLimitStore,
  });
}
