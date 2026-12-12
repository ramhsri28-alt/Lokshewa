# Configuration and verification lifecycle

An examination configuration says how one paper runs: duration, question count, marks,
negative marking, optional passing marks, selection rules, randomisation and availability.
All of these are **capabilities**. No official value is stored in this repository.

## Statuses

| Status | Meaning |
|---|---|
| `unknown` | A configuration row may exist, but the values are not captured |
| `draft` | Values are being collected. Never usable |
| `verified` | Values are checked against a source, not yet approved |
| `approved` | Approved. Usable only when `is_active` is true and every required value is present |
| `retired` | Replaced or withdrawn. Kept for history |

Allowed moves (enforced in `modules/examination/configuration.ts`):

```
unknown → draft → verified → approved → retired
              ↘ verified → draft        (checked again, fails)
```

No jump from `unknown` to `approved`. A retired configuration never returns.

## Required values

A configuration is complete only when all of these are recorded:

- `duration_minutes`
- `total_questions`
- `marks_per_question`
- `total_marks`
- `negative_marks_per_wrong_answer` (0 is a valid, explicit value)

Optional: `passing_marks` and `question_selection_rules`.

## Validation

`validateConfiguration()` checks:

- whole minutes from 1 to 1440;
- whole question count from 1 to 500;
- marks per question above 0 and at most 1000;
- total marks are not negative and equal questions × marks per question;
- the penalty is not negative and not larger than the marks for one correct answer;
- passing marks are not negative and not above the total.

The database repeats the important checks as constraints, because a rule that lives only in
TypeScript can be bypassed by a direct SQL statement.

## Becoming official

An active configuration must satisfy all three:

1. `status = 'approved'`
2. `is_active = true`
3. Every required value is present and valid.

The database enforces 1 and 2 together
(`examination_configurations_active_requires_approval`) and requires the values to be
present when the row is active (`examination_configurations_active_is_complete`). An
approved row must carry `verified_at` and `approved_at`.

A row existing is never enough. `isUsableConfiguration()` is the only gate the services use.

## Attempts and snapshots

When an attempt is created, the service copies the configuration into
`examination_attempts.configuration_snapshot` and records
`configuration_snapshot.capturedAt`. Later edits to the configuration do not change the
attempt. The database refuses to change the snapshot, the paper or the configuration id
on an existing attempt.

## Availability

`availability` is separate from status: `unavailable`, `scheduled`, `available`, `closed`.
`canStartAttempt()` needs `available` or `scheduled`, so an approved configuration can be
active while no new attempt is open.

## Readiness states

`paperReadiness()` reports one of:

`reserved`, `no_configuration`, `unknown_configuration`, `draft_configuration`,
`config_not_approved`, `config_not_active`, `incomplete_configuration`,
`official_active`.

Only `official_active` needs both an approved active syllabus version and an approved
active configuration. Paper II and Paper III always return `reserved`.
