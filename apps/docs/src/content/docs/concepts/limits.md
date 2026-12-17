---
title: Limits
description: What one in-memory client does not do, why, and what to do instead.
---

Querykeep is deliberately small: one process, in memory, one client at a time. Knowing where it stops saves you from building on behavior it does not have. Each limit below says what to do instead.

## One process, one client

A client's limits apply only to that client. Two clients share no keys, permits, or cooldowns, and disposing one does not affect the other. Two browser tabs, two server instances, or two workers each have their own client and their own budget.

There is no cross-tab leader and no shared limit between processes, because that needs locks or shared storage that a polling library cannot assume. If several processes share one upstream quota, split the quota between them in each client's provider limits.

## Background timers

Browsers throttle timers in hidden tabs. A poll that the browser delays is not made up later: the timer fires when it can, and missed ticks are not replayed. If you want polling to stop in a hidden tab, say so with an [`enabled$` gate](/guides/pause-when-hidden/) instead of relying on the browser.

Querykeep has no background service and no durable jobs. When the process ends, polling ends.

## Sources that ignore abort

Querykeep aborts the attempt's `signal` on timeout, pause, and dispose, but it cannot cancel a promise. A `queryFn` that ignores `signal` keeps its admission slot until the promise settles, and the next cycle for that key waits instead of overlapping it. Pass `signal` to every call that accepts one. [Admission](/concepts/admission/#slots-held-by-sources-that-ignore-abort) explains why the slot stays.

## No trailing refresh

A trigger that arrives during a cycle is dropped, and no extra cycle runs when the busy one ends. A slow source therefore never builds a backlog. If you need a result newer than the running cycle, call `refresh()` after the cycle ends: its return value tells you whether it started one.

## Fixed key and fixed schedule

A query's key, `queryFn`, and `intervalMs` are fixed when you create it. There are no reactive parameters and no adaptive interval. To watch another stop, dispose the old query and create a new one, or keep one query per stop. One key means one identity, and a query that changed its key in place would hand readers data for a stop they did not ask for.

## No combined-query type

A board that shows several stops is several queries. Combine their streams in your code; [Combine queries](/guides/combine-queries/) shows how.

## No expiry and no storage

A snapshot does not expire. It stays until a newer success replaces it, and `receivedAt` is the only age signal. Apply a maximum age where you render.

Querykeep does not read or write storage, and it never encodes your payload. Restore and save snapshots yourself, as [Persist snapshots](/guides/persist-snapshots/) shows. Payload size, write durability, and schema changes are yours.

## No framework bindings

Querykeep ships no React hooks or Angular services. A query exposes observables, and both frameworks can read those in a few lines. See [Use with React](/guides/react/) and [Use with Angular](/guides/angular/).

## Runtime requirements

- Node.js 22 or later, or Bun.
- Browsers with `AbortSignal.any` and ES2023 (`Array.prototype.toSorted`): Chrome 116, Firefox 124, Safari 17.4, or later.
- ES modules only. CommonJS is not a goal.
- The type declarations compile with the DOM and ES2023 libraries and `"types": []`. A browser project does not need `@types/node`.
