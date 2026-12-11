# shared/types

**State** Empty. First types arrive in Stage 1.

Domain types that every layer shares. No vendor types, no logic.

Planned groups:

- `paper.ts` — `PaperId`, `PaperConfig`.
- `syllabus.ts` — `Subject`, `Topic`, `Subtopic`, `SourceRef`.
- `question.ts` — `Question`, `QuestionOption`, `QuestionState`.
- `attempt.ts` — `Attempt`, `Answer`, `Score`.
- `progress.ts` — `TopicStat`, `WeakArea`.
- `common.ts` — `Result<T, ErrorKind>`, `ErrorKind`.

Rule: if a type describes a vendor payload, it belongs in `services/`, not here.
