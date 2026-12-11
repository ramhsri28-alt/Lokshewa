# Contributing

This applies to the owner, future collaborators and any coding agent.

## 1. Before you write

1. Read [PROJECT-ARCHITECTURE.md](PROJECT-ARCHITECTURE.md) and the `README.md` of the
   folder you will touch.
2. Find your stage in [ROADMAP.md](ROADMAP.md). Do not work ahead of the open stage.
3. Check [REQUIREMENTS.md](REQUIREMENTS.md) section 7 for an unanswered question that
   blocks your work. If one blocks you, ask; do not guess.

## 2. Rules that never bend

- Work on `main`. No feature branches.
- No business logic in a UI component.
- No module talks to a database, a file store or an AI provider directly. Use `services/`.
- No paper module imports another paper module.
- Shared code takes paper configuration as an input. It never branches on a paper id.
- No secrets in the repository. Keys live in environment variables.
- No paid service without the owner's clear approval.
- No invented official examination facts: no syllabus topic, no pattern, no marking
  scheme, no sample paper. Use verified official sources, record the source and date.
- No folder is "done" because it exists. Read the stage exit criteria.

## 3. The change loop

```
read stage criteria
   → write the smallest change that meets one criterion
   → run the check for that change
   → update the document that describes it
   → commit with an area prefix
```

## 4. Adding files

| You are adding | You also add |
|---|---|
| A folder that holds architecture, a module or a service | `README.md` with purpose, inputs, outputs, "must not do" |
| A code folder under `apps/web/app`, `apps/web/lib`, `apps/web/components` or `tests/unit` | An entry in `apps/web/README.md` or `tests/README.md`. These folders are code, not layers, so they get no separate README |
| A module | Types in `shared/types`, schemas in `shared/schemas`, tests in `tests/unit` |
| An API route | A request/response schema and an entry in `docs/api` |
| A migration | A note in `docs/database`; never edit an applied migration |
| An AI provider | One adapter in `services/ai/providers`; no interface change |
| A decision | A short ADR in `docs/architecture/adr` |

## 5. Tests

- Test behaviour, not implementation details.
- Use fixed fixtures and injected clocks. No live network in tests.
- Name the test after the rule it protects.
- A bug fix gets a test that fails before the fix.

## 6. Commit

Use the message style in [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) section 2.
Stage only the files of the change. Do not commit `node_modules`, build output or `.env`.

## 7. For coding agents

- Stay inside the folders the task names.
- Do not create a database schema, a Supabase project, a deployment or a service account.
- Do not fill Paper II or Paper III with guessed content.
- Do not polish UI. The interface is temporary.
- Stop and ask when a question in `REQUIREMENTS.md` blocks correctness.
- Report what you checked. If you did not run or view something, say so.
