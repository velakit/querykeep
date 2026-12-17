---
title: Query
description: createQuery, the Query interface, triggers, the gate, and calls made during a notification.
---

A query polls one source for one key and holds its state. See [How a query runs](/concepts/lifecycle/) for the model.

## `createQuery`

```ts
function createQuery<T>(config: QueryConfig<T>): Query<T>;
```

Creates a standalone query with no client. It runs the same cycle as a client query.

- It has a private admission object: concurrency 1, a queue of 1, and no provider.
- Start spacing and cooldown do not apply. There is no `cooldown` method.
- It has no registry. `query.key` is the string `query`.
- Two standalone queries share nothing.

### `QueryConfig`

```ts
interface QueryConfig<T> {
  readonly queryFn: QueryFn<T>;
  readonly intervalMs?: number | false;
  readonly timeoutMs?: number;
  readonly admissionTimeoutMs?: number;
  readonly retry?: RetryConfig;
  readonly initialSnapshot?: Snapshot<T>;
  readonly enabled?: boolean;
  readonly refreshOn$?: Observable<unknown>;
  readonly enabled$?: Observable<boolean>;
  readonly now?: () => number;
  readonly elapsed?: () => number;
  readonly scheduler?: SchedulerLike;
}
```

| Option               | Default                              |
| -------------------- | ------------------------------------ |
| `queryFn`            | Required                             |
| `intervalMs`         | `30_000`                             |
| `timeoutMs`          | `10_000`                             |
| `admissionTimeoutMs` | `30_000`                             |
| `retry`              | `{ maxAttempts: 3, delayMs: 1_000 }` |
| `initialSnapshot`    | None                                 |
| `enabled`            | `true`                               |
| `refreshOn$`         | None                                 |
| `enabled$`           | None                                 |
| `now`                | `() => Date.now()`                   |
| `elapsed`            | `() => performance.now()`            |
| `scheduler`          | `asyncScheduler` from RxJS           |

Each option has the same meaning and the same accepted values as on the [client](/reference/client/#clientconfig) and in [`client.query`](/reference/client/#clientquery). Invalid options throw `Invalid <option>`.

## `Query`

```ts
interface Query<T> {
  readonly key: string;
  readonly state$: Observable<QueryState<T>>;
  readonly snapshots$: Observable<Snapshot<T>>;
  readonly events$: Observable<QueryEvent<T>>;
  select<R>(project: (state: QueryState<T>) => R): Observable<R>;
  state(): QueryState<T>;
  refresh(): boolean;
  pause(): void;
  resume(): void;
  dispose(): void;
}
```

### `key`

The canonical key string, equal to `keyId(config.key)`. For `createQuery` it is `'query'`.

### `state$`

- Delivers the current [`QueryState`](/reference/state-and-events/#querystate) on subscribe, then each change.
- All subscribers of one query receive the same changes. Subscribing does not start a cycle.
- Never errors. Source, admission, and trigger failures go to `state.error`.
- Completes on dispose. A subscriber that arrives after dispose receives the final state, then completion.
- Each value is a copy of the envelope and of `snapshot`. `snapshot.data` is the reference `queryFn` returned.

### `snapshots$`

- Replays the latest accepted snapshot, including `initialSnapshot`, then delivers each later success.
- Does not replay older snapshots. Emits nothing until a snapshot exists.
- Emits on every success, also when the payload equals the previous one. `receivedAt` changes.
- Failures do not emit and do not remove the snapshot.
- Completes on dispose. A subscriber that arrives after dispose receives the last snapshot, then completion.

### `events$`

- Delivers [`QueryEvent`](/reference/state-and-events/#queryevent) values as they happen. No replay.
- Completes on dispose. A subscriber that arrives after dispose receives completion only.

### `select`

```ts
select<R>(project: (state: QueryState<T>) => R): Observable<R>;
```

- Returns a new view on every call. Pipeline: `map(project)`, `distinctUntilChanged()`, `shareReplay({ bufferSize: 1, refCount: true })`.
- `distinctUntilChanged` compares with `===`.
- Subscribers of one returned view share one projection. The projection stops when the last of them unsubscribes. The query keeps running.
- Delivers `undefined` like any other value.
- Completes on dispose.

### `state`

```ts
state(): QueryState<T>;
```

- Returns a copy of the current state. Does not start a cycle.
- Works after dispose and returns the final state with `disposed: true`.

### `refresh`

```ts
refresh(): boolean;
```

Asks for a cycle now. Returns `true` only when this call delivered a trigger.

| Situation                                              | Returns | Event                                    |
| ------------------------------------------------------ | ------- | ---------------------------------------- |
| Query can run and no cycle is in progress              | `true`  | None                                     |
| A cycle is in progress (waiting, fetching, or backoff) | `false` | `triggerSkipped` with reason `busy`      |
| Paused, blocked, or not executing                      | `false` | `triggerSkipped` with reason `cannotRun` |
| Disposed                                               | `false` | None                                     |
| Called during a notification of this query             | `false` | The deferred call decides later          |

A skipped trigger is dropped. It is not queued, and no trailing cycle runs after the busy cycle.

`refresh()` does not reset the interval timer.

### `pause` and `resume`

```ts
pause(): void;
resume(): void;
```

- `pause()` sets `paused: true`. `resume()` sets `paused: false`. Neither changes `blocked`.
- A call that does not change the flag does nothing. Both do nothing after dispose.
- When the query stops running, the interval timer stops, a queued ticket leaves admission, backoff ends, and the attempt's `signal` aborts. The phase becomes `idle`.
- Stopping keeps `snapshot` and `error`. A result that arrives after the abort is ignored.
- When the query starts running again, a new interval timer starts and the first cycle runs at once. Ticks missed while stopped are not replayed.

### `dispose`

```ts
dispose(): void;
```

- Stops `enabled$` and `refreshOn$` subscriptions, stops execution, and aborts the attempt's `signal`.
- Frees the key on the client, so `client.query()` can use it again.
- Sets `disposed: true` and `phase: 'idle'`, then completes `state$`, `snapshots$`, and `events$`.
- Keeps `error` and `snapshot` as they were.
- A permit held by an unsettled `queryFn` promise stays held until the promise settles.
- A second call does nothing.

## Triggers and the gate

A trigger is the interval timer, `refresh()`, or a `refreshOn$` value. All three share one path.

### `intervalMs`

- With a number, the first cycle runs when the query starts, then a tick every `intervalMs` from that start.
- With `false`, one cycle runs when the query starts. Later cycles come only from `refresh()` and `refreshOn$`.
- "Starts" includes creation, `resume()`, and the gate opening.
- A tick during a cycle is skipped with reason `busy`.

### `refreshOn$`

- Subscribed when the query is created. The subscription survives pause and resume and ends on dispose.
- A value delivered during that first subscribe, such as the current value of a `BehaviorSubject`, is ignored. It emits no event.
- A later value acts like `refresh()`: it delivers a trigger or is skipped with `busy` or `cannotRun`.
- Completion has no effect on the query.
- An error sets `state.error` and emits `triggerError`. Polling continues. The snapshot stays.

### `enabled$` and `enabled`

- `enabled: false` creates the query with `paused: true`.
- `enabled$` is subscribed before the first cycle. A synchronous first value applies before it.
- `true` opens the gate. Any other value sets `blocked: true`.
- Until `enabled$` emits, the gate is open.
- The gate and `paused` are independent. `true` on `enabled$` does not clear `paused`.
- Completion keeps the last gate value.
- An error keeps the last gate value, sets `state.error`, and emits `triggerError`.

## Calls during a notification

While the query delivers a value to a subscriber of `state$`, `select`, `snapshots$`, or `events$`, calls to `pause`, `resume`, `refresh`, and `dispose` on that query are deferred.

- The deferred calls run in order in a microtask after the delivery.
- `refresh()` returns `false` from inside the delivery. The deferred call still runs and can deliver a trigger or be skipped.
- The first value a new `state$` subscriber receives is covered. The value a new `snapshots$` subscriber receives on subscribe is not.
- A stream never completes in the middle of a delivery.

A subscriber that throws does not stop the query and does not stop other subscribers. RxJS reports the error asynchronously as an unhandled error.
