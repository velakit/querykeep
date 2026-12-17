---
title: Errors
description: The error classes Querykeep exports, where each one appears, and the errors that methods throw.
---

Querykeep exports five error classes. Each extends `Error` and sets `name` to the class name. Test them with `instanceof`.

```ts
import {
  AdmissionClosedError,
  AdmissionOverflowError,
  AdmissionTimeoutError,
  AttemptTimeoutError,
  IllegalTransitionError,
} from '@velakit/querykeep';
```

## Errors on `state.error`

These errors never throw from a method. They appear on `state.error` and in `attemptFailed` or `cycleFailed` events.

| Class                    | Message                | When                                                                          |
| ------------------------ | ---------------------- | ----------------------------------------------------------------------------- |
| `AdmissionOverflowError` | `Admission queue full` | The ticket cannot start now, and the queue already holds `maxQueued` tickets. |
| `AdmissionTimeoutError`  | `Admission timed out`  | The ticket waited `admissionTimeoutMs` in the queue.                          |
| `AdmissionClosedError`   | `Admission closed`     | `client.dispose()` closed admission while the ticket waited.                  |
| `AttemptTimeoutError`    | `Attempt timed out`    | `queryFn` did not settle within `timeoutMs` after the call.                   |

### Admission errors

`AdmissionOverflowError`, `AdmissionTimeoutError`, and `AdmissionClosedError` are admission errors.

- They end the cycle at once. The phase goes from `waiting` to `idle`.
- `queryFn` was not called. They do not count toward `maxAttempts`.
- `shouldRetry` is not called. Only `cycleFailed` is emitted.
- The snapshot stays.

A ticket that can start now does not need a queue slot when no queued ticket is ready. It gets `AdmissionOverflowError` only when the queue is full and an earlier queued ticket is also ready. See [Admission](/concepts/admission/#a-full-queue).

### `AttemptTimeoutError`

- The attempt's `signal` aborts. The error is an attempt failure: `attemptFailed` is emitted and the retry policy applies.
- The timer starts when `queryFn` is called, not while the ticket waits.
- The permit stays held until the `queryFn` promise settles. A retry for the same key waits in admission until then.
- A result that arrives after the timeout is ignored.

## `IllegalTransitionError`

A defect in Querykeep: an internal state change that the current phase does not allow. It is thrown, not stored on `state.error`. Report it as a bug with the message, which names the event and the phase.

## Errors that methods throw

These are plain `Error` instances, thrown synchronously by the call.

| Message                                                                         | Thrown by                                                              |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `Client disposed`                                                               | `client.query()`, `client.cooldown()` after `client.dispose()`         |
| `Duplicate query key: <id>`                                                     | `client.query()` with a key that is already live                       |
| `Unknown provider: <name>`                                                      | `client.query()`, `client.cooldown()`                                  |
| `Invalid queryFn`                                                               | `client.query()`, `createQuery()`                                      |
| `Invalid refreshOn$`, `Invalid enabled$`                                        | `client.query()`, `createQuery()` with a value that has no `subscribe` |
| `Key must contain JSON values`, `Key objects must be plain`, `Cyclic query key` | `keyId()`, `client.query()`, `client.get()`                            |
| `Invalid <option>`                                                              | Any factory or method with an option out of range                      |

`<option>` is one of: `intervalMs`, `timeoutMs`, `admissionTimeoutMs`, `retry.maxAttempts`, `retry.delayMs`, `concurrency`, `maxQueued`, `provider.concurrency`, `provider.minIntervalMs`, `initialSnapshot.receivedAt`, `delayMs` (from `cooldown`), `baseMs`, `capMs`, `jitter`.

`Invalid retry.delayMs` can also end a cycle at run time, when a `delayMs` function returns a value out of range. It then appears on `state.error`.
