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
 * OpenAI-compatible adapter.
 *
 * Works with any server that speaks `/chat/completions`: a self-hosted
 * llama.cpp, vLLM or LocalAI instance, or a hosted free-tier endpoint.
 * The base URL and key come from server environment variables. The key is
 * never logged and never sent to the browser.
 */

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: unknown }; finish_reason?: unknown }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

export function createOpenAiCompatibleProvider(options: OpenAiCompatibleOptions): AiProvider {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    id: 'openai_compatible',
    label: 'OpenAI-compatible server',
    isMock: false,
    isConfigured() {
      return baseUrl.length > 0 && options.apiKey.length > 0;
    },

    async generate(request: AiGenerateRequest) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs);
      try {
        const response = await (request.fetchImpl ?? fetchImpl)(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: request.model,
            messages: request.messages,
            max_tokens: request.maxOutputTokens,
            ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new AiProviderError(
            kindForStatus(response.status),
            `The AI server answered with ${response.status}.`,
            'openai_compatible',
          );
        }

        const payload = (await readJson(response)) as ChatCompletionResponse | null;
        const choice = payload?.choices?.[0];
        const rawText = choice?.message?.content;
        // Some servers return content as parts. Only a plain string is safe
        // to accept here; anything else is treated as no answer.
        const text = typeof rawText === 'string' ? textOrNull(rawText) : null;
        if (!text) {
          throw new AiProviderError(
            'bad_request',
            'The AI server returned no text.',
            'openai_compatible',
          );
        }

        const result: AiGeneratedText = {
          text,
          provider: 'openai_compatible',
          model: request.model,
          usage: {
            promptTokens: countOrNull(payload?.usage?.prompt_tokens),
            completionTokens: countOrNull(payload?.usage?.completion_tokens),
          },
          finishReason:
            typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
          isMock: false,
        };
        return { data: result, error: null };
      } catch (error) {
        throw normaliseFetchFailure(error, 'openai_compatible');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
