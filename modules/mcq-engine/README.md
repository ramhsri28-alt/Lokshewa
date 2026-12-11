# mcq-engine (shared)

**State** Empty. Planned for Stage 4.

## Responsibility

The answer sheet for all papers: build a session, track state, score, and produce a
review.

## Planned inputs

- Questions from `question-bank`.
- A paper configuration: count, duration, marks, negative marking, sections.
- Submitted answers.

## Planned outputs

- A scored attempt: correct, wrong, skipped, total, time used.
- A review list that explains each mark.
- Topic-level results for `progress-analytics`.

## Must not do

- Read the database directly. Take input as arguments.
- Hardcode a marking rule. Take it from configuration.
- Render or format for display.
- Branch on a paper id.

## Test rule

Every scoring rule needs a test with fixed input. A change to a marking rule must change
a test on purpose, never by accident.
