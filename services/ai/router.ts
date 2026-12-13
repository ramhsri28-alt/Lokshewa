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

/** A small fixed-window limiter. Per process, best effort, never a security control. */
export function createUserRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  const now = options.now ?? (() => Date.now());

  return (key: string) => {
    const at = now();
    const recent = (hits.get(key) ?? []).filter((time) => at - time < options.windowMs);
    if (recent.length >= options.limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(at);
    hits.set(key, recent);
    return true;
  };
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
  const allow = createUserRateLimiter({
    limit: config.requestsPerMinute,
    windowMs: 60_000,
    now,
  });

  return {
    config,
    providers: usable,
    describe: () => describeAiConfig(config),

    async generate(request: AiRouterRequest): Promise<ApiResult<AiRouterResult>> {
      if (!config.enabled || usable.length === 0) {
        return { data: null, error: toApiError('provider_not_configured') };
      }
      if (!allow(request.userId)) {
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
        const providerStartedAt = now();

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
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
            const durationMs = now() - providerStartedAt;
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
            const durationMs = now() - providerStartedAt;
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
