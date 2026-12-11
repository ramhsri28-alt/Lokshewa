# Services

Technical access to the outside world. This is the only layer that knows a vendor.

| Service | Responsibility | State |
|---|---|---|
| `config/` | Environment validation, registration policy | Implemented, Stage 1 |
| `database/` | Supabase clients, repositories, error mapping | Implemented, Stage 1 |
| `authentication/` | Auth operations, session, safe redirects | Implemented, Stage 1 |
| `ai/` | Provider interface, routing and adapters | Empty, Stage 6 |
| `storage/` | File upload, signed links, retention | Empty, Stage 3 |
| `ocr/` | OCR provider adapter | Empty, Stage 3 |
| `background-jobs/` | Queues, schedules, job runs and retries | Empty, Stage 7 |

## Rules

1. A service exposes plain functions with typed input and output.
2. A service knows one vendor. Swapping the vendor changes one file.
3. A service never imports from `modules/*` and never contains a study rule.
4. A service never returns a raw vendor object. Normalise the result and the error kind.
5. Configuration comes from the environment. No key in code or in a test.
6. Every service has a fake for tests. No live call in a test.
7. A failure is returned, not thrown and hidden. The caller decides what the user sees.
8. A service does not redirect and does not render. Those are UI concerns.

## Adding a service

1. Create the folder with a `README.md`: purpose, inputs, outputs, "must not do".
2. Define the typed interface and the error kinds.
3. Add a fake implementation for tests.
4. Document the environment variable **names** in `.env.example`, never the values.
5. Note any free-tier limit in `docs/deployment/free-tier.md`.
