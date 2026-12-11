# Paper I — MCQ Practice

**State** Empty. Planned for Stage 4.

## Responsibility

Practice flows that are specific to Paper I: topic drills, mixed sets and a review pass
over wrong answers.

## Planned inputs

- Paper I configuration (count, marks, negative marking) from the database.
- Selection filter from `../question-bank`.
- Scoring from the shared `modules/mcq-engine`.

## Planned outputs

- A practice session definition.
- Per-topic attempt results for `modules/progress-analytics`.

## Must not do

- Score an answer itself. Use `mcq-engine`.
- Hold a number for count, time or marking. Read the configuration.
- Render anything. Return data only.
