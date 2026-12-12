# services/background-jobs

**State** One in-process task queue exists. Scheduled jobs belong to later stages.

## Responsibility

Run work outside the user request, with a visible failure, and leave a seam for a real queue.

## Surface

`services/background-jobs/task-queue.ts`

- `createInProcessTaskQueue({ onError })` — `enqueue(task)`, `drain()`, `size()`, `runs()`.
- `drain()` runs tasks one at a time, never throws, and records each result.

The document upload route and the process route schedule work with Next.js `after()` and this
queue. Progress lives in the database, so a lost task is visible and the retry endpoint
resumes the failed sections.

## Planned jobs (later stages)

| Job | Stage |
|---|---|
| Current affairs collection | 7 |
| Daily digest | 9 |
| Revision reminder | 9 |
| Stale-data check | 9 |

## Rules

- Never hide a failed run. Record it and show it.
- A job is idempotent where it can be. Running it twice must not double the data.
- No paid queue or worker.
