# Paper II — Reserved Track

**Status** Structure only. **No implementation. No rules. No content.**

## Purpose of the placeholder

Paper II has a real place in the architecture from day one, so adding it later is not a
restructure. This file records the intent, not the exam.

## What exists now

```
modules/papers/paper-2/
├── README.md     states the reserved status and the start conditions
└── .gitkeep
```

That is all. There are no code files, no schema, no configuration values.

## What is deliberately unknown

Not one of these is assumed or invented here:

- Syllabus and its topics.
- Paper type: objective, subjective, or mixed.
- Question count, marks, time, negative marking.
- Allowed materials, if any.
- Evaluation method.

## Start conditions

Paper II work may begin only when all of these are true:

1. Verified official PSC material exists for Paper II, with a date.
2. An ADR records that source and the decision to start.
3. A configuration record holds the verified values.
4. Shared modules already cover the capability it needs, or the gap is written down.
5. The roadmap adds rows for Paper II stages.

## Where its code will go

Inside `modules/papers/paper-2/`, using the existing shared modules. No change to the
shared modules should be needed to add a second paper. If one is needed, that is a sign
the shared interface is wrong, and it must be fixed for all papers.
