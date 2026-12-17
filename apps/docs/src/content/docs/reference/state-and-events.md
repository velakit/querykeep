---
title: State and events
description: QueryState, Snapshot, Phase, the error field, and every QueryEvent.
---

These types describe what a query delivers. See [Reading state](/concepts/state/) for which stream to use.

## `QueryState`

```ts
interface QueryState<T> {
  readonly snapshot: Snapshot<T> | undefined;
  readonly error: unknown;
  readonly phase: Phase;
  readonly paused: boolean;
  readonly blocked: boolean;
  readonly disposed: boolean;
}
```

| Field      | Meaning                                                                              |
| ---------- | ------------------------------------------------------------------------------------ |
| `snapshot` | The last accepted success, or `initialSnapshot`, or `undefined`.                     |
| `error`    | The latest failure, or `undefined`. See [The `error` field](#the-error-field).       |
| `phase`    | Where the current cycle is. `idle` when no cycle runs.                               |
| `paused`   | The manual flag from `pause()`, `resume()`, and `enabled: false`.                    |
| `blocked`  | The gate from `enabled$`. `false` when there is no `enabled$` or it has not emitted. |
| `disposed` | `true` after `dispose()`. Final.                                                     |

The query runs cycles only when `paused` and `blocked` are both `false` and `disposed` is `false`.

Each delivered state is a new object. The `snapshot` object is a copy too. `snapshot.data` is not copied.

## `Snapshot`

```ts
interface Snapshot<T> {
  readonly data: T;
  readonly receivedAt: number;
}
```

- `data` is the value the `queryFn` promise resolved with, by reference.
- `receivedAt` is `now()` at the moment the success was accepted: wall-clock milliseconds, `Date.now()` by default.
- An `initialSnapshot` keeps its own `receivedAt` until the first success replaces it.
- Every success replaces the snapshot, also when `data` is equal or the same reference.
- A failure never removes the snapshot. Nothing removes it except a later success.

## `Phase`

```ts
type Phase = 'idle' | 'waiting' | 'fetching' | 'backoff';
```

| Phase      | Meaning                                                    |
| ---------- | ---------------------------------------------------------- |
| `idle`     | No cycle runs.                                             |
| `waiting`  | The cycle holds a ticket in admission.                     |
| `fetching` | `queryFn` was called and its attempt has not ended.        |
| `backoff`  | An attempt failed and the cycle waits for the retry delay. |

### Transitions

| From       | To         | When                                                                                    |
| ---------- | ---------- | --------------------------------------------------------------------------------------- |
| `idle`     | `waiting`  | A trigger starts a cycle.                                                               |
| `waiting`  | `fetching` | Admission grants the ticket and `queryFn` is called.                                    |
| `waiting`  | `idle`     | Admission fails (error set), or the query stops.                                        |
| `fetching` | `idle`     | Success (snapshot replaced, error cleared), the last attempt fails, or the query stops. |
| `fetching` | `backoff`  | The attempt fails and a retry is scheduled.                                             |
| `backoff`  | `waiting`  | The retry delay ends. The retry goes through admission again.                           |
| `backoff`  | `idle`     | The query stops.                                                                        |

"The query stops" means `pause()`, the gate closing, or `dispose()`.

## The `error` field

`error` is `unknown`. It holds whatever was thrown, or one of the library [errors](/reference/errors/).

Set by:

- A failed attempt: the rejection value, a synchronous throw from `queryFn`, or `AttemptTimeoutError`. It is set before backoff, so it is visible during the retry delay.
- A cycle that ends in admission: `AdmissionOverflowError`, `AdmissionTimeoutError`, or `AdmissionClosedError`.
- A `retry.delayMs` function or `shouldRetry` that throws, or a delay out of range. The cycle ends with that error.
- An error from `refreshOn$` or `enabled$`.

Cleared by: a success. Nothing else clears it.

Not changed by: `pause()`, the gate, `dispose()`, an abort, or a skipped trigger.

After retries run out, `error` is the error of the last attempt.

## `QueryEvent`

```ts
type QueryEvent<T> =
  | { readonly type: 'attemptStarted' }
  | { readonly type: 'attemptFailed'; readonly error: unknown }
  | { readonly type: 'retryScheduled'; readonly retryNumber: number; readonly delayMs: number }
  | { readonly type: 'succeeded'; readonly snapshot: Snapshot<T> }
  | { readonly type: 'cycleFailed'; readonly error: unknown }
  | { readonly type: 'triggerSkipped'; readonly reason: TriggerSkipReason }
  | { readonly type: 'triggerError'; readonly error: unknown };
```

| Type             | Emitted when                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `attemptStarted` | `queryFn` is about to be called.                                                                     |
| `attemptFailed`  | An attempt rejected, threw, or timed out. Not emitted for admission errors or aborts.                |
| `retryScheduled` | A retry is scheduled. `retryNumber` starts at 1. `delayMs` is the resolved delay.                    |
| `succeeded`      | A success was accepted. `snapshot` is a copy of the new snapshot.                                    |
| `cycleFailed`    | A cycle ended without success: retries ran out, `shouldRetry` returned `false`, or admission failed. |
| `triggerSkipped` | A trigger was dropped. See [`TriggerSkipReason`](#triggerskipreason).                                |
| `triggerError`   | `refreshOn$` or `enabled$` errored.                                                                  |

Rules:

- Events do not carry the query key. Read `query.key` where you subscribe.
- `events$` does not replay. A subscriber sees only events after it subscribed.
- A state change is delivered on `state$` before the matching event on `events$`. A success reaches `state$`, then `snapshots$`, then `events$`.
- A stopped cycle emits no event. `pause()`, the gate, and `dispose()` are not failures.
- No events are emitted after dispose.

Typical sequences for one cycle:

| Outcome                            | Events                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Success on the first attempt       | `attemptStarted`, `succeeded`                                                                         |
| One retry, then success            | `attemptStarted`, `attemptFailed`, `retryScheduled`, `attemptStarted`, `succeeded`                    |
| Retries run out (`maxAttempts: 2`) | `attemptStarted`, `attemptFailed`, `retryScheduled`, `attemptStarted`, `attemptFailed`, `cycleFailed` |
| `shouldRetry` returns `false`      | `attemptStarted`, `attemptFailed`, `cycleFailed`                                                      |
| Admission fails                    | `cycleFailed`                                                                                         |

## `TriggerSkipReason`

```ts
type TriggerSkipReason = 'busy' | 'cannotRun';
```

| Reason      | Meaning                                                              |
| ----------- | -------------------------------------------------------------------- |
| `busy`      | A cycle is already in progress: `waiting`, `fetching`, or `backoff`. |
| `cannotRun` | The query is paused, blocked, or not executing.                      |

A tick of the interval timer is skipped only as `busy`, because the timer does not run while the query cannot run.
