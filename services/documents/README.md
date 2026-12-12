# services/documents

**State** Implemented. PDF and plain-text extraction adapters for the document pipeline.

## Responsibility

Open an uploaded file and return page text on demand, through one interface.

## Surface

`services/documents/text-extractor.ts`

- `DocumentTextExtractor` (contract in `shared/types/extraction.ts`) — `supports(format)`,
  `open(source)`.
- PDF adapter — `unpdf` (pdf.js). Reads the text layer of one page at a time from one open
  document, so a large file is not copied page by page.
- Plain-text adapter — the decoded UTF-8 content as one page.
- Image adapter — page count one, empty text, so the pipeline asks the OCR engine.
- `createDefaultExtractors()`, `findDefaultExtractor(format)`.
- Errors: `unsupported_format`, `extraction_failed`.

## Adding a format

Write one adapter with `supports` and `open`, then add the format to
`DOCUMENT_FORMATS`, the migration check, the upload MIME map and this list. The pipeline and
the database need no change. DOCX has no adapter yet.

`serverExternalPackages: ['unpdf']` in `apps/web/next.config.ts` keeps the PDF library out of
the client bundle.
