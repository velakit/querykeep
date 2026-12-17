---
title: Log and measure with events$
description: Turn attempt, retry, and trigger events into logs and metrics, tagged with the query key.
---

Use this when you need to know how polling behaves in production: how long attempts take, how often they fail, and whether triggers are being dropped. `state$` tells you where a query is now. `events$` tells you what happened, one fact at a time.

```ts
import { AdmissionTimeoutError } from '@velakit/querykeep';
import type { Query } from '@velakit/querykeep';

function instrument<T>(query: Query<T>): void {
  let startedAt: number | undefined;

  query.events$.subscribe((event) => {
    const tags = { key: query.key };

    switch (event.type) {
      case 'attemptStarted':
        startedAt = performance.now();
        break;
      case 'succeeded':
      case 'attemptFailed':
        if (startedAt !== undefined) {
          metrics.timing('attempt_ms', performance.now() - startedAt, {
            ...tags,
            outcome: event.type,
          });
        }
        startedAt = undefined;
        break;
      case 'retryScheduled':
        console.info(query.key, `retry ${event.retryNumber} in ${event.delayMs} ms`);
        break;
      case 'cycleFailed':
        console.error(query.key, 'cycle failed', event.error);
        if (event.error instanceof AdmissionTimeoutError) metrics.count('admission_timeout', tags);
        break;
      case 'triggerSkipped':
        metrics.count('trigger_skipped', { ...tags, reason: event.reason });
        break;
      case 'triggerError':
        console.error(query.key, 'trigger source failed', event.error);
        break;
    }
  });
}

instrument(departures);
```

`metrics` stands for your metrics client, with `timing(name, ms, tags)` and `count(name, tags)`.

## What happens

Each attempt produces `attemptStarted`, then `succeeded` or `attemptFailed`. A timed-out attempt ends with `attemptFailed` carrying an `AttemptTimeoutError`. A paused or disposed attempt ends with no event, so the next `attemptStarted` overwrites `startedAt`.

A cycle that gives up emits `cycleFailed` after its last `attemptFailed`. A cycle that fails in admission emits only `cycleFailed`, because no attempt ran. The [event table](/reference/state-and-events/#queryevent) lists every sequence.

## Reading the numbers

- **Many `trigger_skipped` with `busy`.** Cycles take longer than `intervalMs`, or wait long in admission. Raise the interval or the provider limits.
- **`trigger_skipped` with `cannotRun`.** Something calls `refresh()` while the query is paused or blocked.
- **`admission_timeout`.** Tickets wait longer than `admissionTimeoutMs`. The provider is saturated or in a long cooldown, or a `queryFn` that ignores `signal` holds a slot.

## Pitfalls

- **No replay.** `events$` delivers only what happens after you subscribe. Subscribe in the same synchronous block that creates the query; the first cycle starts on the next timer turn, so you catch its `attemptStarted`.
- **Events carry no key.** Capture `query.key` in the closure, as above.
- **Completion.** `events$` completes when the query is disposed. Nothing is emitted after that.
