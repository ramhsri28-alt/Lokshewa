import type { SupabaseClient } from '@supabase/supabase-js';
import type { OcrEngine } from '../../shared/types/extraction';
import { OcrFailedError, OcrUnavailableError } from '../../services/ocr';
import { createOwnerAwareAiRouter } from '../ai-settings/resolve';

export function createOwnerAwareOcrEngine(
  supabase: SupabaseClient,
  userId: string,
): OcrEngine {
  return {
    id: 'ai-vision',
    isAvailable() {
      return true;
    },
    async extractText(request) {
      if (!request.mimeType.toLowerCase().startsWith('image/')) {
        throw new OcrUnavailableError(
          'AI OCR supports image files only. PDF pages need a text layer or a separate OCR service.',
        );
      }

      const router = await createOwnerAwareAiRouter({ supabase, userId });
      if (!router.config.enabled || router.providers.length === 0) {
        throw new OcrUnavailableError('No AI provider is configured, so OCR is unavailable.');
      }

      const base64 = Buffer.from(request.bytes).toString('base64');
      const result = await router.generate({
        userId,
        messages: [
          {
            role: 'user',
            content:
              'Extract all readable text from this image. Return only the extracted text, preserving line breaks. If there is no text, return an empty string.',
          },
        ],
        images: [{ mimeType: request.mimeType, base64 }],
        maxOutputTokens: 2000,
      });
      if (result.error || !result.data) {
        throw new OcrFailedError(result.error?.message ?? 'The AI provider could not read this image.');
      }
      return {
        text: result.data.text,
        confidence: null,
        engine: 'ai-vision',
      };
    },
  };
}
