# Modules

Business logic. Nothing here imports a UI library, and nothing here talks to a vendor.

| Folder | Responsibility | State |
|---|---|---|
| `papers/` | Per-paper structure and paper-specific rules | Structure only |
| `papers/paper-1/` | Paper I, the active track | Structure only |
| `papers/paper-2/` | Reserved | Documentation only |
| `papers/paper-3/` | Reserved | Documentation only |
| `question-bank/` | Question model, import, validation | Empty |
| `mcq-engine/` | Selection, timing, scoring, review | Empty |
| `omr-engine/` | OMR sheet parsing and marking | Empty |
| `notes-intelligence/` | Extracted text to structured notes | Empty |
| `current-affairs/` | Collection, tagging, review window | Empty |
| `ai-assistant/` | Assistant behaviour, prompts, memory use | Empty |
| `progress-analytics/` | Metrics, weak areas, revision signals | Empty |
| `notifications/` | Reminders and digests | Empty |

## Rules for every module

1. One `README.md` with purpose, inputs, outputs and "must not do".
2. Pure logic is callable from a test without a network or a browser.
3. Outside access goes through `services/`.
4. Payload shapes come from `shared/schemas`. Domain types come from `shared/types`.
5. No module branches on a paper id. Paper differences arrive as configuration.
6. A module never imports another module's internals. Use its public entry point.

## Adding a module

See [../DEVELOPMENT-WORKFLOW.md](../DEVELOPMENT-WORKFLOW.md) section 7. A module folder
without a `README.md`, types and a test plan is not a module yet.
