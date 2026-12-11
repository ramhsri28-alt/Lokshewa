# services/ocr

**State** Empty. Planned for Stage 3, only if needed.

## Responsibility

Convert a scanned page or image into text, through one provider.

## Planned surface

- `extractText(file, options)` — returns pages with text and a confidence value.
- Normalised error kinds: `unsupported_format`, `quota`, `timeout`, `unknown`.

## Must not do

- Run on every upload. Only when text extraction fails or the file is an image.
- Decide what the text means. That is `modules/notes-intelligence`.
- Use a paid tier without approval.

## Open question

Q6: is OCR needed at first, or are typed PDFs enough? Do not build this until that answer
is recorded. Cost and free-tier limits are documented in
[docs/deployment/free-tier.md](../../docs/deployment/free-tier.md).
