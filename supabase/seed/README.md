# supabase/seed

**State** Empty. Nothing is seeded at this stage.

## Allowed

- Local test fixtures with clearly fake values, such as a topic named `Sample topic`.
- Fixed data used by an integration test.

## Not allowed

- Fake examination papers, fake question sets that look official, or invented syllabus.
- Any real user data or personal data.
- Anything that could be mistaken for an official PSC rule.

## Rule

Seed files are never applied to a production database. A file here must state the test it
supports in a comment at the top.
