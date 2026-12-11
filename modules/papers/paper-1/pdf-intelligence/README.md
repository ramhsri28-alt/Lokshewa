# Paper I — PDF Intelligence

**State** Empty. Planned for Stage 3.

## Responsibility

Paper I's pipeline from an uploaded PDF to usable study material: extract, clean, map to
topics, summarise.

## Planned inputs

- A stored file from `services/storage`.
- Text extraction, with OCR only if needed (open question Q6).
- The Paper I syllabus tree.

## Planned outputs

- Chunks mapped to topic ids, with confidence.
- A summary and candidate note items for `../notes`.
- Candidate questions, saved as `draft` only.

## Must not do

- Run OCR on every file by default.
- Do long work inside one HTTP request.
- Present a mapping as certain when confidence is low.
