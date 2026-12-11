# Paper Separation Plan

## Where each paper lives

```
modules/papers/
├── paper-1/     full structure, active development
├── paper-2/     reserved: README only
└── paper-3/     reserved: README only
```

## What a paper module owns

Only what differs between papers:

- Its syllabus tree and source citations.
- Its paper configuration: question count, time, marks, negative marking, sections.
- Its study workflows, if they differ.
- Its exam simulation settings.
- Any paper-specific question handling.

## What a paper module does not own

Shared behaviour, which lives in `modules/`:

| Capability | Shared module |
|---|---|
| Question model, import, validation | `question-bank` |
| Scoring, timing, attempt state | `mcq-engine` |
| OMR parsing and marking | `omr-engine` |
| PDF and OCR to notes | `notes-intelligence` |
| Current affairs | `current-affairs` |
| Assistant behaviour and memory | `ai-assistant` |
| Progress and weak areas | `progress-analytics` |
| Reminders | `notifications` |

## The dependency rule

```
paper-1  ──►  shared modules  ──►  services  ──►  outside
paper-2  ──►       ▲
paper-3  ──►       │
                   └── no shared module imports a paper module
```

- A paper module may import a shared module.
- A shared module never imports a paper module.
- A paper module never imports another paper module.
- Shared code receives paper configuration as an argument. It never checks a paper id.

## Adding a fourth paper, or filling Paper II

1. Get verified official material. Record the source and the date.
2. Write an ADR with that source.
3. Fill the paper's `README.md` and `docs/examination/paper-N.md`.
4. Add the paper configuration record. Add no code branch.
5. Add roadmap rows for its stages.
6. Only then write code, inside that paper's folder.

## Why this shape

- Paper I can be built now without a later restructure.
- Paper II and Paper III have a real place, not a note in a backlog.
- Shared fixes reach all papers at once.
- A wrong shared abstraction stays visible, because three callers will use it.
