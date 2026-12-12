# Attempt lifecycle

An attempt is one user's run at one paper. The records stay after the paper changes,
because they are history.

## States

```
draft → in_progress → submitted → evaluated
  ↘        ↘
       abandoned
```

| State | Meaning |
|---|---|
| `draft` | Created. No clock running |
| `in_progress` | Started. `started_at` is set |
| `submitted` | Answers closed. `submitted_at` is set. Read-only |
| `evaluated` | Result recorded. Fully read-only |
| `abandoned` | The clock ran out or the user gave up. Kept |

`abandoned` is the only extra state. It is justified: a timed attempt has to record why it
stopped without pretending it was submitted.

Transitions are `ATTEMPT_TRANSITIONS` in `modules/examination/attempts.ts` and are repeated
as a database trigger. No transition skips a state, and no state returns to an earlier one.

## What a submitted attempt keeps

- the user id, the paper and the configuration id;
- the configuration snapshot taken at creation, with `capturedAt`;
- the start, submit and evaluation times;
- the time limit in seconds;
- the question order and the selected options;
- marked-for-review flags and unanswered state;
- the score and the result reference once evaluated.

## Immutability

Two layers:

1. **Application.** `saveAnswers()` refuses when `isAttemptMutable()` is false. Transitions
   are checked before any update.
2. **Database.** `enforce_attempt_immutability()` raises `check_violation` when an update
   tries to change the owner, paper, configuration, snapshot, start time or time limit.
   It freezes a submitted attempt except for the move to `evaluated`, and freezes an
   evaluated attempt completely. `enforce_attempt_question_immutability()` refuses every
   insert, update or delete of an answer row while the parent is submitted or evaluated.

There is no delete policy for attempts or answer rows. Deleting a profile cascades, which is
the account-deletion path.

## Scoring boundary

The lifecycle does not contain a marking rule. `summarizeScore()` takes the marks per
question and the penalty from the configuration, and returns a raw score. A negative raw
score is reported, not hidden. Passing is `null` unless `passing_marks` is set.

Evaluation needs a verified answer key, and no question bank exists yet. `evaluateAttempt()`
therefore exists in the service and is tested, but no API route calls it.

## Ownership

- The attempt row carries `user_id`, taken from the verified session.
- Row-level security limits select, insert and update to `auth.uid() = user_id`.
- Answer rows inherit ownership through their attempt.
- The service filters every query by `user_id` too, so a wrong id returns "not found". It
  never returns another user's attempt.

## What is not implemented

- Filling an attempt with real questions (needs the question bank).
- A timer that closes an expired attempt on the server.
- Evaluation and result screens.
- Resuming an interrupted attempt in the interface.
