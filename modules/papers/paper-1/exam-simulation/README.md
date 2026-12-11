# Paper I — Exam Simulation

**State** Empty. Planned for Stage 5.

## Responsibility

A timed, full-paper Paper I simulation, plus the OMR-based variant when that arrives.

## Planned inputs

- Paper I exam configuration: section list, question count, duration, marking.
- OMR marks from the shared `modules/omr-engine`.
- Scoring from `modules/mcq-engine`.

## Planned outputs

- An exam session with a server-side clock.
- A result report: total, per-section accuracy, time used, unanswered count.

## Must not do

- Guess an official rule. Use verified configuration only.
- Trust a client clock for the exam timer.
- Accept a low-confidence OMR read without flagging it.
