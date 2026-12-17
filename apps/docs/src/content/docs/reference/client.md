---
title: Client
description: createQueryClient, its options and defaults, and the QueryClient methods.
---

The client owns one key registry, one [admission](/concepts/admission/) coordinator, and one set of defaults. Two clients share nothing.

## `createQueryClient`

```ts
function createQueryClient(config?: ClientConfig): QueryClient;
```

Creates a client. Every option is optional. Invalid options throw an `Error` with the message `Invalid <option>` when the client is created.

### `ClientConfig`

```ts
interface ClientConfig {
  readonly defaults?: {
    readonly intervalMs?: number | false;
    readonly timeoutMs?: number;
    readonly admissionTimeoutMs?: number;
    readonly retry?: RetryConfig;
  };
  readonly concurrency?: number;
  readonly maxQueued?: number;
  readonly providers?: Readonly<Record<string, ProviderLimits>>;
  readonly now?: () => number;
  readonly elapsed?: () => number;
  readonly scheduler?: SchedulerLike;
}
```

| Option                        | Default                              | Accepted values                                           | Meaning                                                                                |
| ----------------------------- | ------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `defaults.intervalMs`         | `30_000`                             | Positive integer up to 2147483647, or `false`             | Time between interval triggers. `false` runs one cycle on start and no timer after it. |
| `defaults.timeoutMs`          | `10_000`                             | 0 to 2147483647                                           | Attempt timeout. Starts when `queryFn` is called.                                      |
| `defaults.admissionTimeoutMs` | `30_000`                             | 0 to 2147483647                                           | Longest wait in the admission queue for one ticket.                                    |
| `defaults.retry`              | `{ maxAttempts: 3, delayMs: 1_000 }` | [`RetryConfig`](/reference/keys-and-retries/#retryconfig) | Retry policy for each cycle.                                                           |
| `concurrency`                 | `4`                                  | Positive integer up to 2147483647                         | Attempts in flight across the whole client.                                            |
| `maxQueued`                   | `256`                                | Integer `>= 0`                                            | Tickets that can wait in the admission queue.                                          |
| `providers`                   | `{}`                                 | Record of `ProviderLimits`                                | Named groups that share limits. A query joins one with `provider`.                     |
| `now`                         | `() => Date.now()`                   | Function                                                  | Wall clock. Stamps `receivedAt`.                                                       |
| `elapsed`                     | `() => performance.now()`            | Function                                                  | Monotonic clock. Drives start spacing and cooldown.                                    |
| `scheduler`                   | `asyncScheduler` from RxJS           | `SchedulerLike`                                           | Drives the interval, backoff, attempt timeout, and admission timeout.                  |

`now`, `elapsed`, and `scheduler` exist so tests can control time. Inject all three together.

Durations are milliseconds. The upper bound 2147483647 is the largest delay a JavaScript timer accepts.

### `ProviderLimits`

```ts
interface ProviderLimits {
  readonly concurrency?: number;
  readonly minIntervalMs?: number;
}
```

| Field           | Default | Accepted values                   | Meaning                                                       |
| --------------- | ------- | --------------------------------- | ------------------------------------------------------------- |
| `concurrency`   | No cap  | Positive integer up to 2147483647 | Attempts in flight for this provider. The client cap applies. |
| `minIntervalMs` | `0`     | 0 to 2147483647                   | Start spacing: minimum gap between two attempt starts.        |

## `QueryClient`

```ts
interface QueryClient {
  query<T>(config: ClientQueryConfig<T>): Query<T>;
  get<T = unknown>(key: QueryKey): Query<T> | undefined;
  cooldown(provider: string, delayMs: number): void;
  dispose(): void;
}
```

### `client.query`

```ts
query<T>(config: ClientQueryConfig<T>): Query<T>;

interface ClientQueryConfig<T> {
  readonly key: QueryKey;
  readonly queryFn: QueryFn<T>;
  readonly provider?: string;
  readonly intervalMs?: number | false;
  readonly timeoutMs?: number;
  readonly admissionTimeoutMs?: number;
  readonly retry?: RetryConfig;
  readonly initialSnapshot?: Snapshot<T>;
  readonly enabled?: boolean;
  readonly refreshOn$?: Observable<unknown>;
  readonly enabled$?: Observable<boolean>;
}
```

| Option               | Default                       | Meaning                                                                                                |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `key`                | Required                      | [`QueryKey`](/reference/keys-and-retries/#querykey). Its canonical form must be unique on this client. |
| `queryFn`            | Required                      | [`QueryFn<T>`](/reference/keys-and-retries/#queryfn). Called once per attempt.                         |
| `provider`           | None                          | Name of an entry in `providers`. Without it, only client concurrency and key exclusion apply.          |
| `intervalMs`         | `defaults.intervalMs`         | Same rules as the client default.                                                                      |
| `timeoutMs`          | `defaults.timeoutMs`          | Same rules as the client default.                                                                      |
| `admissionTimeoutMs` | `defaults.admissionTimeoutMs` | Same rules as the client default.                                                                      |
| `retry`              | `defaults.retry`              | Merged field by field with `defaults.retry`. An omitted field keeps the client value.                  |
| `initialSnapshot`    | None                          | A stored [`Snapshot<T>`](/reference/state-and-events/#snapshot). `receivedAt` must be 0 to 2147483647. |
| `enabled`            | `true`                        | `false` creates the query paused.                                                                      |
| `refreshOn$`         | None                          | Extra triggers. See [Query triggers](/reference/query/#triggers-and-the-gate).                         |
| `enabled$`           | None                          | External gate. See [Query triggers](/reference/query/#triggers-and-the-gate).                          |

Behavior:

- The query starts when `query()` returns. The first cycle is scheduled at once unless the query is paused or blocked.
- `query()` registers the canonical key before it builds the query. `get()` returns `undefined` until `query()` returns.
- A failure during creation removes the key again.

`query()` throws, in this order of checks:

| Message                     | Cause                                                                   |
| --------------------------- | ----------------------------------------------------------------------- |
| `Client disposed`           | `dispose()` was called on this client.                                  |
| `Invalid queryFn`           | `queryFn` is not a function.                                            |
| `Invalid refreshOn$`        | `refreshOn$` has no `subscribe` method.                                 |
| `Invalid enabled$`          | `enabled$` has no `subscribe` method.                                   |
| Key errors                  | See [`keyId`](/reference/keys-and-retries/#keyid).                      |
| `Duplicate query key: <id>` | A live query on this client has the same canonical key.                 |
| `Unknown provider: <name>`  | `provider` is not a key of `providers`.                                 |
| `Invalid <option>`          | A timing, retry, or `initialSnapshot.receivedAt` value is out of range. |

### `client.get`

```ts
get<T = unknown>(key: QueryKey): Query<T> | undefined;
```

- Returns the live query for the canonical form of `key`.
- Returns `undefined` when no query has that key, when that query is disposed, or while `query()` for that key is still running.
- Does not check `T`. The caller asserts the payload type.
- Throws the key errors of [`keyId`](/reference/keys-and-retries/#keyid) for an invalid key.

### `client.cooldown`

```ts
cooldown(provider: string, delayMs: number): void;
```

- Sets the provider's not-before time to the later of its current value and `elapsed() + delayMs`.
- Only extends. A shorter cooldown after a longer one changes nothing.
- Shares the not-before time with `minIntervalMs`.
- Affects only queries with this `provider`. Attempts already in flight continue.
- Throws `Client disposed`, `Unknown provider: <name>`, or `Invalid delayMs` (outside 0 to 2147483647).

### `client.dispose`

```ts
dispose(): void;
```

- Closes admission first. Every queued ticket fails with `AdmissionClosedError`. That error goes to `state.error`, and `shouldRetry` is not called.
- Then disposes every live query. An attempt in flight is aborted, and its query keeps the error it had.
- A permit held by a `queryFn` promise that has not settled stays held until it settles.
- A second call does nothing.
- After dispose, `query()` and `cooldown()` throw `Client disposed`, and `get()` returns `undefined`.

See [Owners and control](/concepts/control/) for when to dispose.
