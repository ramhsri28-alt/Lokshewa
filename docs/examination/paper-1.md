# Paper I — First Paper

**Status** Structure complete. No implementation yet. Development focus from Stage 2.

## Module structure

```
modules/papers/paper-1/
├── README.md
├── syllabus/           Syllabus tree for Paper I, with a source per node
├── question-bank/      Paper I question sources and paper-specific handling
├── mcq-practice/       Practice sessions and topic drills
├── exam-simulation/    Timed full-paper simulation settings
├── notes/              Paper I notes and revision sheets
├── pdf-intelligence/   PDF extraction results mapped to Paper I topics
└── study-workflows/    Study plans and the daily loop
```

Each folder has a `.gitkeep` and a `README.md`. The folders are empty of code on purpose.

## What Paper I will use from shared modules

`question-bank`, `mcq-engine`, `omr-engine`, `notes-intelligence`, `current-affairs`,
`ai-assistant`, `progress-analytics`, `notifications`.

## Rules

- Syllabus content comes from verified official PSC material, with a source and a date
  per node. No invented topics.
- Question count, time and marking live in the paper configuration record, not in code.
- If a Paper I need is also a Paper II need, it goes to a shared module.
- Nothing in this folder may import `paper-2` or `paper-3`.

## Open items

- Q1: official syllabus source and version. Blocks Stage 2.
- Q3: exact MCQ pattern. Blocks Stage 4.
- Q4: OMR sheet layout. Blocks Stage 5.
