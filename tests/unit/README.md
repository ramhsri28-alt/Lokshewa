# tests/unit

**State** Empty.

One folder per module under test, named after the module:

```
tests/unit/
├── mcq-engine/
├── omr-engine/
├── question-bank/
├── notes-intelligence/
├── current-affairs/
├── progress-analytics/
└── notifications/
```

Rules: pure input and output, no database, no network, an injected clock, and a test name
that states the rule. Fast enough to run on every save.
