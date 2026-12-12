import type { ApiResult } from '../../shared/types/api';
import type { NoteKind } from '../../shared/types/library';

/**
 * AI generation interface.
 *
 * This task adds no AI integration. The interface exists so a provider adapter
 * can be added in Stage 6 without touching the notes or study-package code.
 *
 * Rules kept here:
 * - No provider is simulated. With no key, generation returns
 *   `provider_not_configured`.
 * - A provider never marks output as verified. Output is a draft that needs
 *   review.
 * - A paid model is never selected silently.
 */

export interface StudyGenerationRequest {
  kind: NoteKind;
  documentTitle: string;
  chapterTitle: string | null;
  pageNumbers: readonly number[];
  sourceText: string;
  language: 'ne' | 'en';
}

export interface GeneratedStudyDraft {
  title: string;
  body: string;
  provider: string;
  model: string | null;
}

export interface StudyGenerationProvider {
  readonly id: string;
  isConfigured(): boolean;
  generate(request: StudyGenerationRequest): Promise<ApiResult<GeneratedStudyDraft>>;
}

/** The honest default: AI generation is unavailable. */
export const unconfiguredGenerationProvider: StudyGenerationProvider = {
  id: 'none',
  isConfigured() {
    return false;
  },
  async generate() {
    return {
      data: null,
      error: {
        code: 'provider_not_configured',
        message:
          'AI generation is not configured. Write or edit the note by hand. No AI output is produced or simulated.',
      },
    };
  },
};

export type AiEnvSource = Record<string, string | undefined>;

/** Gemini, OpenRouter, NVIDIA NIM and Groq adapters belong to Stage 6. */
export const PLANNED_AI_PROVIDERS = ['gemini', 'openrouter', 'nvidia-nim', 'groq'] as const;

/**
 * Resolve a provider from configuration. No adapter is registered yet, so this
 * always returns the unconfigured provider. It never reads a key it cannot use.
 */
export function createStudyGenerationProvider(
  source: AiEnvSource = process.env,
): StudyGenerationProvider {
  const requested = (source.AI_GENERATION_PROVIDER ?? 'none').trim().toLowerCase();
  if (!requested || requested === 'none') return unconfiguredGenerationProvider;
  return {
    id: requested,
    isConfigured() {
      return false;
    },
    async generate() {
      return {
        data: null,
        error: {
          code: 'provider_not_configured',
          message: `The "${requested}" provider has no adapter in this version. Nothing was generated.`,
        },
      };
    },
  };
}

export function aiGenerationStatus(provider: StudyGenerationProvider): {
  configured: boolean;
  provider: string;
  plannedProviders: readonly string[];
  message: string;
} {
  return {
    configured: provider.isConfigured(),
    provider: provider.id,
    plannedProviders: PLANNED_AI_PROVIDERS,
    message: provider.isConfigured()
      ? 'An AI provider is configured. Generated content still needs review and approval.'
      : 'AI generation is pending provider configuration. Notes can be created from extracted text and edited by hand.',
  };
}
