# PDF intelligence and notes

**State** Implemented in code, tested with unit and service tests, and committed to local
`main`. No migration has been applied to a real Supabase project and no live upload has been
run. Supabase Storage, the bucket policies and the signed links are written but unverified
against a real project.

This stage turns an uploaded study file into page text, chapters and editable notes. It
does **not** collect the official syllabus, create questions, or call an AI provider.

## Supported formats

| Format | Detection | Extraction |
|---|---|---|
| PDF | `%PDF-` signature | Per-page text layer |
| PNG | PNG signature | Page image, needs OCR |
| JPEG | `FF D8 FF` signature | Page image, needs OCR |
| TXT | Valid UTF-8 text | Whole file as one page |

The format comes from the file bytes, never from the name or the declared type. The name
extension and the declared type must agree with the bytes, or the upload is refused with
`unsupported_format` / `content_mismatch`. DOCX is not supported yet; the extractor
interface is the place to add it.

Limits: 20 MB per file, 5000 pages, 500 MB of original files per user. These are
`LIBRARY_LIMITS` in `shared/constants/library.ts` and match the migration constraints.

## Upload and processing flow

1. The browser posts a multipart form to `POST /api/v1/documents`.
2. The server checks the session, the bytes, the extension, the declared type and the quota.
3. The original file goes to the private `documents` bucket at
   `<userId>/<documentId>.<ext>`. Both identifiers are UUIDs, so no user text reaches the
   path.
4. A `documents` row is inserted with status `uploaded`. If the insert fails, the stored
   object is removed so no orphan file stays.
5. The route returns `201` at once and schedules processing with Next.js `after()`. The
   document row carries the progress, so a page refresh shows the real state.
6. Processing downloads the file, opens it once, and reads pages in sections of ten. Each
   section is stored in `document_processing_sections`; each page is upserted into
   `document_pages` on `(document_id, page_number)`.
7. The document ends as `completed`, `partially_processed` or `failed`.

Steps 5 to 7 are the background-job seam. `services/background-jobs/task-queue.ts` is a
working in-process queue; a real worker can replace it without a change in the document
service. On a free serverless host a long document can outlive the request. Nothing is lost:
every completed section is stored, and the retry endpoint resumes the failed pages.

## Digital PDF versus scanned PDF

**Digital PDF.** `unpdf` (pdf.js) reads the text layer page by page through one open
document. Reading order follows the PDF text items, with `hasEOL` starting a new line. Page
numbers are the PDF page numbers and never change.

**Scanned PDF or image.** A page with an empty text layer is not given guessed text. The
pipeline asks the OCR engine for the page. With no engine configured, the page is stored as
`failed` with `error_code = 'ocr_unavailable'` and `needs_review = true`, and the document
becomes `partially_processed`.

## OCR: what is real and what is not

There is one provider-independent interface, `OcrEngine`, and two adapters:

| Adapter | State | Behaviour |
|---|---|---|
| `none` (default) | Working | Reports `ocr_unavailable`. No text is produced. |
| `http` | Written, tested with a fake server, **never run in production** | Sends a page image to a self-hosted OCR service and reads `{ text, confidence }`. |

No free OCR engine runs inside the Next.js free hosting tier: a real engine needs a native
binary or a page renderer, and the free function runtime has neither. A PDF page cannot be
rendered to an image by this code, so the HTTP adapter accepts PNG and JPEG only and refuses
a PDF page with `ocr_unavailable`.

Set `OCR_ENGINE=http` and `OCR_SERVICE_URL` to use a locally run OCR service. This has not
been tested against a real service. Do not claim OCR works in production.

OCR text below 0.8 confidence, or without a confidence value, is stored with
`needs_review = true`; a database constraint enforces it for `extraction_method = 'ocr'`.

## Large documents, retry and idempotency

- Page count is read before processing.
- Pages are split into sections of ten (`LIBRARY_LIMITS.sectionPageCount`).
- Progress is stored after each section (`progress_percent`, `pages_processed`).
- A failed section keeps its error; the next section still runs.
- `POST /documents/:id/process` with `{ "retryFailedOnly": true }` reprocesses only pages
  with status `failed`. Successful pages are not touched.
- A page range can be selected with `pageStart` and `pageEnd`.
- Pages are upserted on `(document_id, page_number)` and sections on
  `(document_id, section_index)`, so a second run cannot duplicate a row. A test checks it.

## Storage

- One **private** bucket named `documents`, `public = false`, 20 MB object limit.
- Bucket policies allow `select`, `insert` and `delete` only when the first path segment is
  the signed-in user id: `(storage.foldername(name))[1] = auth.uid()::text`.
- No public URL is ever produced. `GET /api/v1/documents/:id/file` checks ownership and
  redirects to a signed link that lasts two minutes.
- `services/storage/document-storage.ts` is the only file that touches the bucket.

## Original-file retention and deletion

The stored preference is: process the file, keep the extracted text and the study material,
and allow the original file to be deleted later.

- The original file is kept until the user deletes it. Nothing deletes it automatically.
- `DELETE /api/v1/documents/:id?scope=original` removes only the storage object. The
  document row records `original_deleted_at`, clears `storage_path`, and keeps every page,
  chapter, section, note and source excerpt.
- The interface says, before the action, that exact page checking against the original will
  no longer work and that a deleted file cannot be recovered.
- If storage refuses the delete, the row is not changed. The two can never disagree: a check
  constraint requires `original_deleted_at` and `storage_path` to be set together.
- `DELETE /api/v1/documents/:id` removes the original file and then the document row. Pages,
  chapters, sections, notes and note sources are removed by `on delete cascade`. The
  confirmation text says so.
- A deleted document cannot be processed again; the API answers `409 conflict` and points at
  the extracted text.
- One user's id is in their query and their storage folder, so a deletion cannot reach another
  user's rows or objects.

## Source traceability

```
document → page → chapter → section → extracted text → note → note source (page, excerpt)
```

- `study_note_sources` holds every page a note uses, with an excerpt copied from the page at
  the time of writing.
- A note about a document cannot be created without at least one page reference
  (`invalid_input`), and it cannot be approved without one.
- A note with several source pages keeps all of them.
- Page numbers never change when a page text is corrected by hand.
- When the original file is deleted, the note page says that exact page checking is no
  longer possible. The stored excerpt is the record.
- No page-level claim is made when the extraction could not establish the page: a chapter
  is a page range, and a source without a page has `page_number = null`.

## Chapters and sections

- `document_chapters` is a page range with a title, `origin` (`detected` or `manual`) and
  `status` (`suggested` or `confirmed`).
- `POST /documents/:id/chapters/suggest` reads the extracted text and looks for a heading at
  the top of a page: a keyword (`Chapter`, `Unit`, `अध्याय`, `एकाइ`, `पाठ`, …) or a short
  heading-only page. The result is a suggestion only.
- With no evidence, the endpoint returns `409 conflict` and creates nothing. A chapter title
  is never invented; a neutral "Pages 3-6" label exists for a hand-made range.
- A detected chapter stays `suggested` until the user confirms it.
- `document_sections` is a named page range inside a chapter, and must stay inside it.
- The user can rename a chapter, change its page range, add or remove sections, and delete a
  chapter.

## Notes and the study package

`study_notes` holds one editable note. `kind` is one part of the package:

1. `chapter_notes` — organized chapter notes
2. `revision_summary`
3. `important_facts`
4. `flashcards`
5. `mnemonics`
6. `mcq_drafts` (drafts only; the question bank is a later stage)
7. `predicted_questions` — must be labelled as an AI prediction, never as a real question

Statuses: `draft`, `generated`, `needs_review`, `approved`, `rejected`. Allowed changes are
in `modules/notes-intelligence/notes.ts` and enforced again by a database trigger.

- **Approved notes are frozen.** The API refuses an edit with `409 conflict`; the UI offers
  "New revision", which copies the note into a draft and keeps the approved row.
- A generated note is not verified. Editing generated text sends it to `needs_review`.
- A deterministic draft (`POST /documents/:id/chapters/:chapterId/notes`) copies the extracted
  page text with `[पृष्ठ N]` markers. It invents nothing, and starts as `generated`.
- Every AI-dependent part is labelled `ai_required` and stays missing until a provider exists.
- `buildStudyPackage` in `study-package.ts` composes the outline; it never fills a part that
  has no note.

Nepali is the default note language (`language = 'ne'`). English technical terms, organism
names, scientist names and proper nouns stay in the text as written; no literal translation
is forced.

## AI generation: interface only

`services/ai/generation-provider.ts` defines `StudyGenerationProvider`. With no key it
returns `provider_not_configured` and produces nothing. No adapter is registered in this
task; Gemini, OpenRouter, NVIDIA NIM and Groq belong to Stage 6. Nothing is simulated, and no
paid model is selected.

## Optional syllabus mapping

- `documents`, `document_chapters` and `study_notes` each carry a nullable
  `syllabus_topic_id` and a `syllabus_mapping_status` (`unmapped`, `suggested`, `confirmed`).
- The app works with no syllabus at all. Nothing forces a mapping, and the UI says the item
  is unmapped.
- A new mapping starts as `suggested`. A confirmed mapping needs a real topic; a topic marked
  unmapped is refused.
- Mapping never reprocesses the file and never changes a document id, page or note body.
- Paper II and Paper III use the same columns; there is no paper-specific table.
- No syllabus subject, chapter or topic is created here. The topic list stays empty until
  verified official data exists.

## Environment variables

| Name | Needed | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | Publishable key; RLS still applies |
| `OCR_ENGINE` | no | `none` (default) or `http` |
| `OCR_SERVICE_URL` | only for `http` | Base URL of a self-hosted OCR service |
| `OCR_API_KEY` | no | Optional bearer token for that service |
| `AI_GENERATION_PROVIDER` | no | Reserved; no adapter exists yet |

No service-role key is used. No key is needed to build or to run the tests.

## Free-tier limits

| Limit | Value | Source |
|---|---|---|
| Storage bucket | 1 GB | Supabase free plan |
| Per-object upload | 20 MB here (provider allows more) | `LIBRARY_LIMITS`, bucket setting |
| Original files per user | 500 MB here | `LIBRARY_LIMITS` |
| Request duration | Short on serverless free tiers | Sections of ten pages and stored progress |
| Background worker | None on the free tier | In-process queue after the response |

## Implemented versus pending

Implemented: upload and validation, private storage, PDF/TXT extraction, image and scanned
page detection, OCR interface with a disabled default and an untested HTTP adapter, page
chunking, failed-section retry, page correction, chapter detection and organization,
sections, note creation and editing, the seven-part package outline, source traceability,
optional syllabus mapping, original-file deletion and document deletion, RLS policies and
tests.

Pending: a live Supabase run, a working production OCR engine, DOCX, AI generation adapters,
question-bank integration, and any official syllabus data.

## Tests

| File | Covers |
|---|---|
| `tests/unit/library/formats.test.ts` | File types, size, mismatch, safe storage path |
| `tests/unit/library/chunking.test.ts` | Section planning, progress, retry selection |
| `tests/unit/library/extraction.test.ts` | Real generated PDF, page numbers, empty page, TXT, OCR adapters |
| `tests/unit/library/pipeline.test.ts` | Chunking, partial results, failed section, retry, idempotency |
| `tests/unit/library/content.test.ts` | Chapter detection, note rules, package, mapping |
| `tests/unit/library/document-service.test.ts` | Upload, quota, processing, chapters, notes, traceability, deletion, ownership |
| `tests/unit/database/library-migrations.test.ts` | Tables, RLS, policies, storage bucket, immutability |
| `tests/unit/schemas/library.test.ts` | API input contracts |

The test PDF is generated in memory by `buildTestPdf`, so the repository holds no binary
fixture. No fabricated study material is stored as application content.
