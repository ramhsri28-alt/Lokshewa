import type { AiGeneratedText } from '../../../shared/types/ai';
import {
  AiProviderError,
  countOrNull,
  kindForStatus,
  normaliseFetchFailure,
  readJson,
  textOrNull,
  type AiGenerateRequest,
  type AiProvider,
} from '../provider';

/**
 * Ollama adapter.
 *
 * Ollama runs on a machine you own. A local instance on a laptop is NOT
 * reachable from a deployed website, so `baseUrl` must be an address the
 * server can reach. No key is required by default; a protected reverse proxy
 * may need one.
 */

export interface OllamaOptions {
  baseUrl: string;
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
}

interface OllamaResponse {
  message?: { content?: unknown };
  done_reason?: unknown;
  prompt_eval_count?: unknown;
  eval_count?: unknown;
}

export function createOllamaProvider(options: OllamaOptions): AiProvider {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    id: 'ollama',
    label: 'Ollama (self-hosted)',
    isMock: false,
    isConfigured() {
      return baseUrl.length > 0;
    },

    async generate(request: AiGenerateRequest) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs);
      try {
        const response = await (request.fetchImpl ?? fetchImpl)(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: request.model,
            messages: request.messages,
            stream: false,
            options: {
              num_predict: request.maxOutputTokens,
              ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
            },
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new AiProviderError(
            kindForStatus(response.status),
            `The Ollama server answered with ${response.status}.`,
            'ollama',
          );
        }

        const payload = (await readJson(response)) as OllamaResponse | null;
        const rawText = payload?.message?.content;
        const text = typeof rawText === 'string' ? textOrNull(rawText) : null;
        if (!text) {
          throw new AiProviderError('bad_request', 'The Ollama server returned no text.', 'ollama');
        }

        const result: AiGeneratedText = {
          text,
          provider: 'ollama',
          model: request.model,
          usage: {
            promptTokens: countOrNull(payload?.prompt_eval_count),
            completionTokens: countOrNull(payload?.eval_count),
          },
          finishReason: typeof payload?.done_reason === 'string' ? payload.done_reason : null,
          isMock: false,
        };
        return { data: result, error: null };
      } catch (error) {
        throw normaliseFetchFailure(error, 'ollama');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
