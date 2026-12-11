# ai-assistant (shared)

**State** Empty. Planned for Stage 6.

## Responsibility

The study assistant's behaviour: prompt templates, memory use, answer formatting and the
safety limits.

## Planned inputs

- A user request: explain, quiz me, summarise.
- Context: notes, a question, a topic.
- A provider from `services/ai`.

## Planned outputs

- An answer or a stream of chunks, with a normalised error kind.
- Memory entries the user can inspect and reset.
- A quota-aware message when a provider is exhausted.

## Must not do

- Talk to a vendor. Use the `services/ai` interface.
- State an official exam fact. Point to a source instead.
- Send another user's content to a provider.
- Hide a provider fallback or a quota failure.

## Memory rule

Personal memory is per user, visible, and resettable. It never holds secrets.
