# question-bank (shared)

**State** Empty. Planned for Stage 4.

## Responsibility

The one question model for all papers: create, import, tag, validate and version.

## Planned inputs

- Manual entry and file import.
- Topic ids from a paper's syllabus module.
- Generated candidates from `notes-intelligence` or `ai-assistant`, always `draft`.

## Planned outputs

- Questions with state: `draft` → `verified` → `retired`.
- A selection query: by paper, topic, difficulty, count.
- A validation result with a reason.

## Must not do

- Import a paper module.
- Score an attempt. That belongs to `mcq-engine`.
- Let a question reach practice while its state is `draft`.
- Hold official counts or marking rules.

## Owner of

Question state machine and the source reference rule
([docs/examination/source-policy.md](../../docs/examination/source-policy.md)).
