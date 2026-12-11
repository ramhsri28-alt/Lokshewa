# Paper I — Question Bank

**State** Empty. Planned for Stage 4.

## Responsibility

Paper I's view of questions: which subjects and difficulty mix a session draws from, and
which paper-specific checks apply before a question is usable.

## Planned inputs

- Questions and validation state from the shared `modules/question-bank`.
- Paper I topic ids from `../syllabus`.

## Planned outputs

- A selection filter for a Paper I session.
- A validation gate that rejects a `draft` or `unverified` question.

## Must not do

- Duplicate the shared question model.
- Store official counts or marks in code.
- Accept an AI-generated question without validation.
