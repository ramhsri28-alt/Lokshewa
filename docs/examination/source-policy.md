# Official Source Policy

This project makes claims about an official examination. Wrong data wastes study time.

## Rules

1. An official fact needs a source: publisher, URL or document name, and the date checked.
2. Acceptable sources: the Public Service Commission's own publications and notices, and
   the official syllabus document. A coaching site, a blog or an AI answer is **not** a source.
3. Every syllabus node stores its source reference. A node without a source is not shown
   as official.
4. Values that drive scoring — count, time, marks, negative marking — live in a
   configuration record, with the source recorded next to them.
5. When the official rule changes, add a new configuration version. Do not overwrite
   history. An old attempt must still be explainable.
6. AI may explain, summarise and generate practice questions from verified content. AI
   never produces an official fact.
7. A generated question is `draft` until a person validates it against a source.
8. If a fact is uncertain, mark it `unverified` and do not use it in scoring.

## Where sources are recorded

| Fact | Recorded in |
|---|---|
| Syllabus node | `syllabus_sources` table, per node |
| Paper configuration | `paper_configs` row, with source and date |
| Question | `questions.source_ref` |
| Current affairs item | `affairs_sources` |

## Checklist before a fact is used in scoring

- [ ] The source is official.
- [ ] The URL or document is recorded.
- [ ] The date checked is recorded.
- [ ] The value is in configuration, not in code.
- [ ] A test uses that configuration value, not a hardcoded number.
