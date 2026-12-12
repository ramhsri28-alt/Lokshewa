# notes-intelligence

**State** Implemented for Stage 2 (PDF intelligence and notes). Pure rules and orchestration;
no framework imports.

## Responsibility

Turn an uploaded study file into page text, chapters, sections and editable notes, and keep
every item tied to its source page.

## Files

| File | Owns |
|---|---|
| `formats.ts` | Upload validation from bytes, safe storage path |
| `chunking.ts` | Section planning, progress, retry selection, derived status |
| `chapter-detection.ts` | Heading evidence, suggestions, page excerpts |
| `pipeline.ts` | Page-by-page extraction, OCR hand-off, sections, progress, idempotency |
| `notes.ts` | Note status rules, approval rules, revisions, deterministic draft text |
| `study-package.ts` | The seven package parts, what exists, what needs AI |
| `syllabus-mapping.ts` | Optional mapping rules |
| `document-service.ts` | Upload, process, chapters, sections, deletion |
| `note-service.ts` | Notes, status changes, revisions, traceability, mapping |
| `index.ts` | Public surface |

## Rules kept

- Nothing is invented. An empty page becomes a failed page that needs OCR, never guessed text.
- Chapter suggestions are `suggested` until a human confirms them; no chapter is created when
  the text gives no evidence.
- An approved note is never replaced. A change is a new revision row.
- Generated text is not verified text. Each note keeps its status and its generation source.
- AI generation is unavailable without a provider. No output is simulated.
- Syllabus mapping is optional and never needs a reprocess.
- The pipeline depends on interfaces (`DocumentTextExtractor`, `OcrEngine`, `PipelineStore`),
  so a format or an engine is an adapter, not a rewrite.

## Must not do

- Import React or a browser API.
- Call an AI provider. Use `services/ai/generation-provider`.
- Delete an original file automatically.
- Mark generated output as approved or verified.
