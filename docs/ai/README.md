# AI study companion

**State** Stage 5 backend and one page are implemented and tested locally, and the
workflow has now been exercised against the real dedicated Supabase project
(`tgbmlffathagthldwzrq`): migrations 7 and 8 are applied, the shared rate limiter is
verified live, and chat/conversation/memory CRUD plus the open-attempt answer-key
guard were checked through the real API with the explicit local mock provider.
Nothing is verified against a real cognitive provider (no `AI_*` secret is
configured — see "Blocked" in
[../verification/stage4-stage5-operational.md](../verification/stage4-stage5-operational.md)),
or in a signed-in browser session (the Freebuff preview cannot complete
sign-in; see that file).

## What works

| Layer | Where | State |
|---|---|---|
| Provider interface and router | `services/ai` | Timeout, retry, fallback, per-user limit, safe log |
| Mock provider | `services/ai/providers/mock.ts` | Deterministic test answers, always labelled |
| Ollama adapter | `services/ai/providers/ollama.ts` | Ready; needs a reachable base URL |
| OpenAI-compatible adapter | `services/ai/providers/openai-compatible.ts` | Ready; needs a base URL and key |
| Retrieval | `modules/ai-assistant/retrieval.ts` | Pages, notes, approved questions, submitted results, memory |
| Prompt assembly | `modules/ai-assistant/prompts.ts` | Source, page and answer-key rules |
| Untrusted content guard | `modules/ai-assistant/untrusted-content.ts` | Quotes sources, removes instruction-like lines |
| Examination safety | `modules/ai-assistant/exam-safety.ts` | Open-attempt refusal, page check, redaction |
| Memory | `modules/ai-assistant/memory-service.ts` | Six categories, dedupe, relevance filter, edit, delete, opt-in summary |
| Chat pipeline | `modules/ai-assistant/chat-service.ts` | Conversation, retrieval, answer, citations |
| Draft questions | `modules/ai-assistant/draft-questions.ts` | Stored as drafts only |
| Storage interface | `services/storage/provider.ts` | Provider independent; mock adapter |
| API | `apps/web/app/api/v1/ai/` | chat, conversations, summaries, memories, status, drafts |
| Page | `apps/web/app/ai/page.tsx` | Chat, sources, document focus, memory list, memory edit, conversation delete |

## Database state

Migrations `20261216000000_create_ai_study_companion.sql` and
`20261217000000_create_ai_rate_limits.sql` are applied to the dedicated project,
creating six AI tables plus one private rate-limit table:

`ai_conversations`, `ai_messages`, `ai_message_citations`, `ai_memories`,
`ai_generated_questions`, `ai_content_chunks`, and `ai_rate_limits`.

The applied schema is 37 tables with row-level security and 95 policies in `public`
(`ai_rate_limits` and `question_version_keys` have no policy by design).
Live checks confirmed per-user profile isolation, the shared rate limiter
(2 allowed, 3rd blocked, per-user counters, spoofed user id refused), and that
unauthenticated REST access is denied.

Nothing else is pending in the database. No vector extension is needed: retrieval uses
keyword scoring, and an optional JSON embedding column is ready for a later upgrade.

## How to enable a provider

With nothing set, a development run uses the mock provider. To use a real one:

```bash
AI_PROVIDER=ollama
AI_OLLAMA_URL=http://127.0.0.1:11434
AI_OLLAMA_MODEL=llama3.2
```

or

```bash
AI_PROVIDER=openai_compatible
AI_OPENAI_BASE_URL=https://your-server.example/v1
AI_OPENAI_API_KEY=...
AI_OPENAI_MODEL=your-model
```

**Owner settings on the website (Way A).** The owner can also save the server address,
model name and API key on **Settings → AI provider (owner only)**. The values are stored
in `public.ai_owner_settings` (migration `20261221000000`). Only the owner account can
read or change the row. The key is stored in plain text in this project's database and
is never shown on the website or returned by an API route. `modules/ai-settings/resolve.ts`
uses the saved row before env values, so AI chat, draft questions and news summaries
work at once with no Vercel secret and no new deploy. With no saved row, env behaviour
is unchanged.

A laptop Ollama instance is not reachable from a deployed website. Use an address the server
can reach. See [../architecture/ai-providers.md](../architecture/ai-providers.md).

## Memory lifecycle

| Step | How | Verified flag |
|---|---|---|
| A chat turn | Nothing is saved. Short-term context stays in the conversation. | - |
| The user types a fact | `POST /api/v1/ai/memories` | `true` by default |
| The user asks for a conversation summary | `POST /api/v1/ai/conversations/:id/summary` | `false` until the user confirms it |
| The user edits a row | `PATCH /api/v1/ai/memories/:id` from the page | stays as it was unless the user sends `verified` |
| The user deletes a row | `DELETE /api/v1/ai/memories/:id`, status becomes `deleted` | - |
| A repeated fact | The same category and normalised text update one live row | - |

Rules in code:

- A message is never turned into memory automatically. Only an explicit request does that,
  so a temporary question cannot become a permanent fact.
- A memory is used in a prompt only when a question word appears in it, or when it is a
  user-confirmed learning preference. An unrelated row is not sent.
- An unconfirmed row is labelled `unconfirmed` in the prompt and in the page.
- Every read, write and delete filters on the signed-in user, in addition to row-level
  security.

## Security rules

- An answer key is never discussed while an attempt is open. The request is refused before a
  provider is called.
- Only a submitted or evaluated result is read. An open attempt's results are never read.
- AI never writes a score, a result or a configuration.
- A page number is cited only when that page row was retrieved. A page the model invents is
  reported to the user as a warning and is not stored.
- Uploaded text is data, not an instruction. A source line is quoted inside a `<source>`
  block, common instruction-like phrases are replaced, and the system prompt states that a
  source is never a rule. Removing phrases is a mitigation, not the whole defence: the model
  has no tool, no database write and no key, so an obeyed instruction still cannot change a
  row.
- Every query filters on the signed-in user, in addition to row-level security.
- No key reaches browser code. No key appears in a log.
- An AI-generated question lives in its own table. Review and a manual copy are required
  before it can become an official question.

## Tests

`tests/unit/ai/*.test.ts` and `tests/unit/database/ai-migrations.test.ts` cover provider
routing, configuration, retrieval ownership, page references, duplicate memory, memory
deletion, the answer-key guard, untrusted text, citations, draft separation, storage
ownership and the SQL shape. They use an in-memory database and a fake provider.

## Still open

- Configure a real provider (owner Settings form, or `AI_*` variables in Freebuff
  Project Secrets) and verify it live with a rotated key. The key pasted in chat
  on 2026-12-14 is exposed and must be deleted in Google AI Studio; it was not used.
  Until a real provider is saved, a non-production run uses the labelled mock
  provider only, and production refuses the mock and returns
  `provider_not_configured` (503).
- Verify the signed-in `/ai` page in a normal browser at 375px and 1280px. The
  Freebuff preview blocks sign-in submission (`Invalid Server Actions request`,
  forwarded-host mismatch), so this remains unverified; the API paths are verified.
- Choose and implement an external storage provider. Cloudflare R2 has **not** been
  approved and was not introduced. See [../architecture/object-storage.md](../architecture/object-storage.md).
- Optional: an embedding provider and a vector index.
