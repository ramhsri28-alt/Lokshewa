# services/background-jobs

**State** Empty. Planned from Stage 7.

## Responsibility

Queues and schedules: run a job, retry it, record the run, expose a failure.

## Planned surface

- `enqueue(jobName, payload)` — small work, deferred.
- `defineJob(name, handler, { retries, timeout })`.
- `recordRun(jobName, status, duration, errorKind)`.
- Scheduled handlers for current affairs and notifications.

## Planned jobs (later stages)

| Job | Stage |
|---|---|
| PDF extract and map | 3 |
| Current affairs collection | 7 |
| Daily digest | 9 |
| Revision reminder | 9 |
| Stale-data check | 9 |

## Must not do

- Run long work inside a user request.
- Run a job without a timeout and a retry limit.
- Hide a failed run. Record it and show it.
- Import a module's private internals, or hold study rules.

## Rules

- Free-tier time limits shape every job. Split work into small batches.
- A test injects a fake clock and a fake queue.
- A job is idempotent where it can be. Running it twice must not double the data.
