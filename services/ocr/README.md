# services/ocr

**State** Implemented as an interface with two adapters. The default is disabled; the HTTP
adapter is untested against a real service.

## Responsibility

Convert a page image into text, through one provider, and report confidence honestly.

## Surface

`services/ocr/index.ts`

- `OcrEngine` — `id`, `isAvailable()`, `extractText({ bytes, mimeType, pageNumber })`.
- `disabledOcrEngine` — the default. Rejects with `ocr_unavailable`. No text is invented.
- `createHttpOcrEngine({ url, apiKey })` — posts a page image and reads `{ text, confidence }`.
- `createOcrEngineFromEnv()` — `OCR_ENGINE=none|http`, `OCR_SERVICE_URL`, `OCR_API_KEY`.
- `ocrStatus(engine)` — a message for the interface.

## Honest limits

- No OCR engine runs in the free Next.js hosting tier.
- A PDF page cannot be rendered to an image here, so the HTTP adapter accepts PNG and JPEG
  only and refuses a PDF page with `ocr_unavailable`.
- The HTTP path has been tested with a fake server only. It has not run in production.
- No paid OCR service is used.

## Rules

- Run only when a page has no text layer.
- Never return guessed text. An empty result is an empty result.
- Low confidence is marked for review by the pipeline and again by a database constraint.
