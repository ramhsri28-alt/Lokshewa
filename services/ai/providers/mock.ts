import type { AiGeneratedText } from '../../../shared/types/ai';
import type { AiGenerateRequest, AiProvider } from '../provider';

/**
 * Deterministic local provider for development and tests.
 *
 * It is not an AI model. It repeats part of the prompt so a developer can see
 * that the pipeline, citations and memory work. Every answer is marked
 * `isMock: true`, and the router refuses to build it in production unless
 * `AI_ALLOW_MOCK=true` is set on purpose.
 */

const MOCK_PREFIX = '[TEST PROVIDER] This is a fixed local sample answer, not real AI output.';

function lastUserMessage(request: AiGenerateRequest): string {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    const message = request.messages[index];
    if (message?.role === 'user') return message.content;
  }
  return '';
}

/** A stable answer: the same request always gives the same text. */
export function mockAnswerFor(request: AiGenerateRequest): string {
  const user = lastUserMessage(request).replace(/\s+/g, ' ').trim().slice(0, 200);
  const hasSources = /\[source \d+\]/.test(request.messages.map((m) => m.content).join('\n'));
  return [
    MOCK_PREFIX,
    `You asked: "${user || 'nothing'}".`,
    hasSources
      ? 'Sources were passed to the provider. Open the source list to check each page reference.'
      : 'No source material was retrieved for this turn.',
    'Configure a real provider (Ollama or an OpenAI-compatible server) for genuine answers.',
  ].join('\n\n');
}

export function createMockProvider(): AiProvider {
  return {
    id: 'mock',
    label: 'Local test provider',
    isMock: true,
    isConfigured() {
      return true;
    },
    async generate(request: AiGenerateRequest) {
      const text = mockAnswerFor(request);
      const result: AiGeneratedText = {
        text,
        provider: 'mock',
        model: request.model || 'mock-1',
        usage: { promptTokens: null, completionTokens: Math.ceil(text.length / 4) },
        finishReason: 'stop',
        isMock: true,
      };
      return { data: result, error: null };
    },
  };
}
