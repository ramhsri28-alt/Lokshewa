import type { OcrEngine, OcrRequest, OcrResult } from '../../shared/types/extraction';

/**
 * OCR service.
 *
 * No OCR engine runs inside the free hosting tier: a real engine needs either a
 * native binary or a page renderer, and neither is available in this Next.js
 * runtime. This module therefore defines one provider-independent interface and
 * two adapters:
 *
 * - `none` (default): reports that OCR is unavailable. The pipeline marks the
 *   page `failed` with `ocr_unavailable`. No text is invented.
 * - `http`: sends the page image to a self-hosted OCR service the user runs.
 *   It is the only working path today, and it has not been tested in production.
 *
 * A paid OCR service is not used and is not accepted here.
 */

export class OcrUnavailableError extends Error {
  readonly code = 'ocr_unavailable';

  constructor(message = 'No OCR engine is configured.') {
    super(message);
    this.name = 'OcrUnavailableError';
  }
}

export class OcrFailedError extends Error {
  readonly code = 'ocr_failed';

  constructor(message: string) {
    super(message);
    this.name = 'OcrFailedError';
  }
}

export const disabledOcrEngine: OcrEngine = {
  id: 'none',
  isAvailable() {
    return false;
  },
  async extractText(): Promise<OcrResult> {
    return Promise.reject(new OcrUnavailableError());
  },
};

export interface HttpOcrOptions {
  url: string;
  apiKey?: string | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Sends a page image. A PDF page must already be rendered as an image. */
  acceptsMimeTypes?: readonly string[];
}

/** Adapter for a self-hosted OCR endpoint. Response: `{ text, confidence? }`. */
export function createHttpOcrEngine(options: HttpOcrOptions): OcrEngine {
  const url = options.url.replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20000;
  const accepted = options.acceptsMimeTypes ?? ['image/png', 'image/jpeg'];

  return {
    id: 'http',
    isAvailable() {
      return url.length > 0;
    },
    async extractText(request: OcrRequest): Promise<OcrResult> {
      if (!accepted.includes(request.mimeType)) {
        throw new OcrUnavailableError(
          'The OCR service accepts page images only. A PDF page must be rendered as an image first.',
        );
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(`${url}/ocr`, {
          method: 'POST',
          headers: {
            'content-type': request.mimeType,
            'x-page-number': String(request.pageNumber),
            ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
          },
          body: new Blob([new Uint8Array(request.bytes)], { type: request.mimeType }),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new OcrFailedError(`The OCR service answered with ${response.status}.`);
        }
        const payload = (await response.json()) as { text?: unknown; confidence?: unknown };
        if (typeof payload.text !== 'string') {
          throw new OcrFailedError('The OCR service returned no text field.');
        }
        const confidence =
          typeof payload.confidence === 'number' && Number.isFinite(payload.confidence)
            ? Math.max(0, Math.min(1, payload.confidence))
            : null;
        return { text: payload.text, confidence, engine: 'http' };
      } catch (error) {
        if (error instanceof OcrUnavailableError || error instanceof OcrFailedError) throw error;
        if (error instanceof Error && error.name === 'AbortError') {
          throw new OcrFailedError('The OCR service timed out.');
        }
        throw new OcrFailedError('The OCR service could not be reached.');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export type OcrEnvSource = Record<string, string | undefined>;

/**
 * Pick an engine from configuration. There is no silent fallback to a paid
 * provider: an unknown value gives the disabled engine.
 */
export function createOcrEngineFromEnv(source: OcrEnvSource = process.env): OcrEngine {
  const mode = (source.OCR_ENGINE ?? 'none').trim().toLowerCase();
  if (mode === 'http') {
    const url = (source.OCR_SERVICE_URL ?? '').trim();
    if (!url) return disabledOcrEngine;
    return createHttpOcrEngine({ url, apiKey: source.OCR_API_KEY ?? null });
  }
  return disabledOcrEngine;
}

export function ocrStatus(engine: OcrEngine): {
  available: boolean;
  engine: string;
  message: string;
} {
  return engine.isAvailable()
    ? {
        available: true,
        engine: engine.id,
        message:
          'An OCR service is configured. OCR text is marked uncertain until you review it.',
      }
    : {
        available: false,
        engine: engine.id,
        message:
          'No OCR engine is configured. Scanned pages and images are flagged as needing OCR; no text is guessed.',
      };
}
