---
title: Reading state
description: state$, state(), snapshots$, select, and events$, and what a reader can and cannot change.
---

A query keeps one state object and publishes every change to it. Many parts of an app can read that state at once: a departures board, a status badge, a logger. None of them start, slow down, or stop the query. This page explains what each stream delivers and which one to pick.

## Readers are passive

A query starts when it is created and runs whether anyone listens or not. Subscribing does not start a fetch. Unsubscribing does not stop polling, even when the last subscriber leaves. Ten readers of one query share one execution and see the same changes.

Think of the departure board in a station hall: it updates on its own schedule, and a passenger who looks away does not switch it off. Starting and stopping belong to the [owner](/concepts/control/).

## One state object

Every stream is built on one `QueryState`:

```ts
interface QueryState<T> {
  readonly snapshot: { readonly data: T; readonly receivedAt: number } | undefined;
  readonly error: unknown;
  readonly phase: 'idle' | 'waiting' | 'fetching' | 'backoff';
  readonly paused: boolean;
  readonly blocked: boolean;
  readonly disposed: boolean;
}
```

The snapshot and the error live side by side. A failed cycle sets `error` and keeps the last good `snapshot`, so a screen can show old departures with a warning instead of an empty board.

```ts
departures.state$.subscribe((state) => {
  if (state.snapshot) renderBoard(state.snapshot.data);

  showWarning(state.error !== undefined);
  showSpinner(state.phase !== 'idle');
});
```

`departures` is the query from the [Quickstart](/start/quickstart/). `renderBoard`, `showWarning`, and `showSpinner` stand for your UI code.

## Pick a stream

| You want                                      | Read              |
| --------------------------------------------- | ----------------- |
| Everything, to render a screen                | `state$`          |
| The current value inside a handler            | `state()`         |
| Each successful result, to save or forward it | `snapshots$`      |
| One derived value that changes less often     | `select(project)` |
| What happened and when, for logs and metrics  | `events$`         |

`state$` delivers the current state when you subscribe, then each change. `state()` returns the same object synchronously and never fetches. `snapshots$` delivers the latest snapshot on subscribe, then each new success; failures do not appear on it. `events$` delivers facts such as `attemptFailed` and `triggerSkipped` as they happen, with no replay. See [Log and measure with events$](/guides/observe-events/).

## Derived views with `select`

`select` maps the state to a smaller value and only emits when that value changes:

```ts
const nextDue$ = departures.select((state) => state.snapshot?.data[0]?.dueAt);

nextDue$.subscribe((dueAt) => {
  console.log(dueAt ?? 'no departures yet');
});
```

The view compares values with `===`. A phase change from `idle` to `waiting` does not reach the subscriber above, because `dueAt` stays the same string. `undefined` is a real value and is delivered.

Each `select()` call returns a new view. Subscribers of one view share one projection, so create the view once and pass it around. A projection that builds a new array or object on every state, such as `data.filter(...)`, emits on every change, because a new array is never `===` to the old one. Select the stored reference, or a primitive, when you want fewer emissions.

## How old is the data

`receivedAt` is the wall-clock time, in milliseconds, when the success was accepted. A snapshot does not expire: it stays until a newer success replaces it, through any number of failures. Compute the age where you show it:

```ts
const snapshot = departures.state().snapshot;
const ageMs = snapshot ? Date.now() - snapshot.receivedAt : undefined;
```

Querykeep has no maximum age on purpose. Only your screen knows whether 2-minute-old departures are fine or wrong.

## Copies and payload references

`state()`, `state$`, and `snapshots$` deliver copies of the state envelope and of `{ data, receivedAt }`. Changing a delivered object does not change the query.

`data` itself is not copied. It is the same reference `queryFn` returned, shared by every reader. A `Date` or a `Map` in the payload stays a `Date` or a `Map`; Querykeep never encodes the payload. Treat `data` as read-only, because a mutation is visible to every other reader.

## Streams end only on dispose

Source failures, admission errors, and trigger errors go to `state.error`. They never error a stream. `state$`, `snapshots$`, `events$`, and every `select` view complete when the query is disposed, and at no other time.

## Rules

- Subscribing never fetches. Unsubscribing never stops the query.
- `state$` replays the current state. `snapshots$` replays the latest snapshot. `events$` does not replay.
- A failure never removes the snapshot.
- Delivered state is a copy. `data` is a shared reference.
- Streams never error. They complete on dispose.

Exact behavior per stream is in the [Query reference](/reference/query/#query).
