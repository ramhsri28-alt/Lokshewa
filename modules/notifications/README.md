# notifications (shared)

**State** Empty. Planned for Stage 9.

## Responsibility

Decide **what** to tell the user and **when**. Delivery is a service concern.

## Planned inputs

- A study plan and a revision queue.
- User preferences and quiet hours.
- Job results, such as a failed current-affairs collection.

## Planned outputs

- A list of notification intents: type, title, body, due time.
- A suppression decision, with a reason.

## Must not do

- Send anything itself. Delivery belongs to `services/background-jobs` or a delivery
  service added later.
- Run its own timer. Use an injected clock.
- Send without a user preference record.
- Ignore quiet hours.

## Test rule

Schedule and suppression are pure functions of an input and a clock. Test both.
