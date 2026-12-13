# Documentation

| Folder | Holds |
|---|---|
| [setup/](setup/) | Run it: install, environment variables, Supabase, Google OAuth, migrations, backups |
| [architecture/](architecture/) | Layer rules, dependency direction, AI provider design, object storage, ADRs |
| [database/](database/) | Current tables, schema plan, conventions, migration policy |
| [api/](api/) | Implemented endpoints, contract conventions |
| [security/](security/) | What is implemented, known gaps, secrets policy |
| [deployment/](deployment/) | Hosting plan, free-tier limits, backup reality |
| [examination/](examination/) | Paper separation, Paper II and Paper III placeholders, source policy |
| [documents/](documents/) | Upload, extraction, OCR limits, chunking, chapters, notes, traceability, retention |
| [questions/](questions/) | Question bank, versions, sources, AI validation, practice modes, scoring, key protection |
| [ai/](ai/) | AI study companion: provider rules, retrieval, memory, examination safety, pending database work |

Start here to run the project: [setup/local-development.md](setup/local-development.md).

Rules:

- Documentation changes in the same commit as the code it describes.
- Every decision that is hard to undo gets an ADR.
- Never write a rule for Paper II or Paper III until an official source is verified.
