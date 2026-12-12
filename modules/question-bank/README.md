# question-bank (shared)

**State** Implemented as product step 3. Used by Paper I. Paper II and Paper III reuse it without
any change, but neither has content.

## Responsibility

One question model for every paper: create, tag, map, validate, version and select. Practice rules
and the attempt orchestration also live here because they are shared by all three practice modes.

## Inputs

- Manual entry through the question editor.
- Generated candidates from a provider, always reviewed before they are usable.
- Optional topic ids from a paper's syllabus module.
- Source pages from `services/database/documents-repository`.

## Outputs

- Questions in state `draft`, `needs_review`, `approved`, `rejected` or `archived`.
- Exact, versioned wording with the key held outside client reach.
- A selection for a practice attempt and a frozen rule set.
- A stored result per submitted attempt.

## Must not do

- Import a paper module.
- Invent a syllabus row, a topic, a duration or a marking rule.
- Let an unapproved question reach practice.
- Show a correct option before submission.
- Keep a second scoring engine. It uses `modules/examination/scoring.ts`.

## Files

| File | Holds |
|---|---|
| `questions.ts` | Draft validation, status transitions, edit rule, selection gate |
| `duplicates.ts` | Normalised key, exact and close duplicate detection |
| `validation.ts` | Hybrid validation signals and the three decisions |
| `selection.ts` | Scope matching, seeded shuffle, availability counts |
| `practice.ts` | Mode rules, readiness, frozen snapshot reading, practice summary |
| `generation.ts` | Provider interface, unconfigured default, candidate review |
| `question-service.ts` | Create, edit, status change, detail, list, generation |
| `practice-service.ts` | Start, load, save answers, check, submit, result, overview |

Documentation: [docs/questions/README.md](../../docs/questions/README.md).
