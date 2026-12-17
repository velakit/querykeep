---
title: Keys and retries
description: QueryKey, keyId, QueryFn, RetryConfig, and exponentialBackoff.
---

## `QueryKey`

```ts
type JsonValue =
  null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };

type QueryKey = readonly JsonValue[];
```

A key identifies a query on its client. Put every value that changes the result, or who may see it, into the key.

## `keyId`

```ts
function keyId(key: QueryKey): string;
```

Returns the canonical key string. `query.key` and the client registry use it.

- Array order is kept. `['departures', 'stop-A']` and `['stop-A', 'departures']` are different keys.
- Plain-object keys are sorted. `[{ stop: 'stop-A', line: '42' }]` and `[{ line: '42', stop: 'stop-A' }]` are the same key.
- The result is `JSON.stringify` of the normalized key.

```ts
import { keyId } from '@velakit/querykeep';

keyId(['departures', 'stop-A']); // '["departures","stop-A"]'
```

Throws:

| Message                        | Cause                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `Key must contain JSON values` | `undefined`, a function, a symbol, a bigint, `NaN`, or an infinite number.                                   |
| `Key objects must be plain`    | An object whose prototype is not `Object.prototype`: `Date`, `Map`, a class instance, `Object.create(null)`. |
| `Cyclic query key`             | The key contains itself.                                                                                     |

## `QueryFn`

```ts
interface QueryFnContext {
  readonly signal: AbortSignal;
}

type QueryFn<T> = (context: QueryFnContext) => Promise<T>;
```

- Called once per attempt. Close over the inputs it needs.
- `signal` aborts when the attempt times out, the query is paused or blocked, or the query is disposed.
- A synchronous throw counts as a failed attempt.
- A result that arrives after `signal` aborted is ignored.
- The admission permit is held until the returned promise settles, also after an abort. Pass `signal` to `fetch` so an abort ends the request.

## `RetryConfig`

```ts
interface RetryConfig {
  readonly maxAttempts?: number;
  readonly delayMs?: DelayMs;
  readonly shouldRetry?: (error: unknown) => boolean;
}

type DelayMs = number | ((context: RetryDelayContext) => number);

interface RetryDelayContext {
  readonly retryNumber: number;
}
```

| Field         | Default | Accepted values                                       |
| ------------- | ------- | ----------------------------------------------------- |
| `maxAttempts` | `3`     | Positive integer up to 2147483647                     |
| `delayMs`     | `1_000` | 0 to 2147483647, or a function that returns one       |
| `shouldRetry` | None    | Function. Without it, every attempt error is retried. |

Rules:

- `maxAttempts` counts the first attempt. `maxAttempts: 1` means no retries.
- Retries happen inside one cycle. Each retry waits `delayMs` in `backoff`, then goes through admission again.
- A `delayMs` function is called once per retry. `retryNumber` is 1 for the first retry.
- A delay outside 0 to 2147483647 ends the cycle with `Invalid retry.delayMs`.
- `shouldRetry` is called after a failed attempt when attempts remain. `false` ends the cycle.
- `shouldRetry` is not called for admission errors. Admission errors end the cycle and are not attempts.
- A `retry` object on a query is merged field by field with the client's `defaults.retry`.

## `exponentialBackoff`

```ts
function exponentialBackoff(options: {
  readonly baseMs: number;
  readonly capMs: number;
  readonly jitter: 'full' | 'none';
  readonly random?: () => number;
}): (context: RetryDelayContext) => number;
```

Returns a `delayMs` function.

- `jitter: 'none'` returns `min(capMs, baseMs * 2 ** (retryNumber - 1))`.
- `jitter: 'full'` returns `random() * min(capMs, baseMs * 2 ** (retryNumber - 1))`.
- `random` defaults to `Math.random`.
- Throws `Invalid baseMs`, `Invalid capMs`, or `Invalid jitter` for values outside 0 to 2147483647 or an unknown jitter.

```ts
import { exponentialBackoff } from '@velakit/querykeep';

const delayMs = exponentialBackoff({ baseMs: 1_000, capMs: 8_000, jitter: 'none' });
// retryNumber 1, 2, 3, 4, 5 → 1_000, 2_000, 4_000, 8_000, 8_000
```
