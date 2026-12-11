# notes-intelligence (shared)

**State** Empty. Planned for Stage 3.

## Responsibility

Turn extracted document text into structured study material: clean text, split it, map it
to topics, summarise it.

## Planned inputs

- Text from `services/ocr` or a PDF text extractor.
- A topic tree from the active paper module.

## Planned outputs

- Chunks with a topic guess and a confidence value.
- Summaries with a citation back to the source page.
- Candidate questions, saved as `draft` only.

## Must not do

- Import a paper module. The topic tree arrives as an argument.
- Call an AI provider directly. Use `services/ai`.
- Store a full copyrighted document.
- Hide a low-confidence mapping.

## Free-tier note

Long documents must be processed in queued batches, not in one request. See
[docs/deployment/free-tier.md](../../docs/deployment/free-tier.md).
