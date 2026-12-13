# ai-assistant (shared)

**State** Implemented in Stage 5 as a backend module with tests. One page uses it at `/ai`.

## Responsibility

The study companion's behaviour: retrieval, prompt assembly, memory, examination safety and
the answer pipeline. It never talks to a vendor; it calls `services/ai/router.ts`.

## Files

| File | Purpose |
|---|---|
| `retrieval.ts` | Read the user's own pages, notes, approved questions, submitted results and memory. Keyword score, duplicate removal, honest notes. |
| `prompts.ts` | System rules and the prompt for one turn. |
| `untrusted-content.ts` | Quote uploaded text and remove instruction-like lines from it. |
| `exam-safety.ts` | Active-attempt states, answer-key refusal, page-reference check, value redaction. |
| `memory-service.ts` | Durable memory: dedupe, update, delete, retrieval, conversation summary. |
| `chat-service.ts` | One answered turn: guard, conversation, retrieval, memory, provider, citations. |
| `draft-questions.ts` | Draft practice questions from the user's sources. Stored as drafts only. |

## Rules kept in code

- Never state an official exam fact. Point to a source.
- Never invent a page number. A page is cited only when the page row was read.
- Never send another user's content to a provider. Every query filters on the user.
- Never reveal an answer key while an attempt is open. The request is refused before the
  provider is called.
- Never write an examination result, a score or a configuration.
- Never store every message as memory. A caller must ask, and a duplicate updates one row.
- An AI-derived memory is `verified: false` until the user confirms it.
- A generated question never enters `public.questions`.

## Memory categories

`conversation_summary`, `learning_preference`, `learning_progress`, `weak_topic`,
`recurring_mistake`, `revision_history`. Each row has an owner, a category, content, an
optional source reference, timestamps and a status. The user can edit or delete every row.

## Tests

`tests/unit/ai/` covers routing, retrieval, memory, examination safety, untrusted text,
citations, drafts and storage ownership. All use a fake database and a fake provider.
