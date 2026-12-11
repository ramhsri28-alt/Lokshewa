# tests

**State** Empty. First tests arrive in Stage 1.

| Folder | Holds | Runs against |
|---|---|---|
| `unit/` | Module logic, pure functions, scoring, schedule rules | No network, no database |
| `integration/` | API route plus database plus one service boundary | Local database |
| `end-to-end/` | Full user journeys | Running app |

## Rules

1. No live network in a test. Use a fake adapter or a recorded fixture.
2. Inject a clock. Never depend on the real time.
3. Name a test after the rule it protects: `scoring: negative marking subtracts one third`.
4. A bug fix gets a test that fails before the fix.
5. Test behaviour, not private function names.
6. A test that needs a real document uses a small fixture, not a copyrighted book.
7. Do not weaken an assertion to make a check pass.

## What each stage must test

The roadmap lists the required tests per stage. A stage is not complete without them.

## Later

When CI arrives in Stage 1, it runs the same commands as the local checks, so "passing"
has one definition.
