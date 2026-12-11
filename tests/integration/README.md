# tests/integration

**State** Empty.

One file per API group. Each test starts from a known database state, calls the route
handler, and checks the response against the schema in `shared/schemas`.

Covered later: auth and session (Stage 1), syllabus read (Stage 2), document upload
(Stage 3), practice session (Stage 4), exam result (Stage 5), assistant fallback (Stage 6).

Rules: local database only, migrations applied from scratch, no live provider, and a reset
between tests.
