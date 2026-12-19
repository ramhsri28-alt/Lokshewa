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

interface ContentPart {
  type: string;
  text?: string;
  image_url?: { url: string };
}

function buildMessages(
  messages: readonly { role: string; content: string }[],
  images: readonly { mimeType: string; base64: string }[],
): unknown[] {
  if (images.length === 0) return messages.map((message) => ({ ...message }));
  const result = messages.map((message) => ({ role: message.role, content: message.content as string | ContentPart[] }));
  // Attach images to the last user turn, or add a user turn when there is none.
  let targetIndex = -1;
  for (let i = result.length - 1; i >= 0; i -= 1) {
    const entry = result[i];
    if (entry && entry.role === 'user') {
      targetIndex = i;
      break;
    }
  }
  const parts: ContentPart[] = [];
  if (targetIndex >= 0) {
    const entry = result[targetIndex]!;
    if (typeof entry.content === 'string' && entry.content.trim().length > 0) {
      parts.push({ type: 'text', text: entry.content });
    }
  }
  for (const image of images) {
    parts.push({ type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.base64}` } });
  }
  if (parts.length === 0) parts.push({ type: 'text', text: 'Extract the text from the attached image.' });
  if (targetIndex >= 0) {
    result[targetIndex]!.content = parts;
  } else {
    result.push({ role: 'user', content: parts });
  }
  return result;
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
        // Vision models accept an OpenAI-style content array. When images are
        // attached, turn the last user message into a multimodal turn.
        const messages = buildMessages(request.messages, request.images ?? []);
        const response = await (request.fetchImpl ?? fetchImpl)(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: request.model,
            messages,
            max_tokens: request.maxOutputTokens,
            ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let providerMessage = '';
          try {
            const raw = (await response.clone().json()) as unknown;
            const errorPayload = (Array.isArray(raw) ? raw[0] : raw) as {
              error?: { message?: unknown };
              message?: unknown;
            } | null;
            const candidate =
              typeof errorPayload?.error?.message === 'string'
                ? errorPayload.error.message
                : typeof errorPayload?.message === 'string'
                  ? errorPayload.message
                  : null;
            if (candidate) providerMessage = candidate.trim().slice(0, 300);
          } catch {
            // Ignore a body that is not JSON.
          }
          const message =
            providerMessage.length > 0
              ? `${response.status}: ${providerMessage}`
              : `The AI server answered with ${response.status}.`;
          throw new AiProviderError(kindForStatus(response.status), message, 'openai_compatible');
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
