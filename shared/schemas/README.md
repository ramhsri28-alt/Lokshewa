# shared/schemas

**State** Empty. First schemas arrive with the first endpoint in Stage 1.

Request and response shapes, one file per API group. Both the route handler and the UI
import the same schema, so the contract cannot drift.

Planned files: `auth.ts`, `syllabus.ts`, `documents.ts`, `notes.ts`, `questions.ts`,
`practice.ts`, `exam.ts`, `assistant.ts`, `affairs.ts`, `progress.ts`, `notifications.ts`.

Rules:

- One schema per request and one per response. Name them `<Action>Request` / `<Action>Response`.
- Validation happens at the boundary. A module may assume valid input.
- A breaking change to a schema follows the rule in [docs/api/README.md](../../docs/api/README.md).
