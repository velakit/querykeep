---
title: Why Querykeep
description: The polling problems Querykeep solves, what you still write yourself, and when another tool fits better.
---

Polling one API starts small: a timer, a variable for the last value, and a boolean for "request in flight". It stops being small when several stops, feeds, or devices share one upstream budget. Requests overlap, a burst of retries earns a 429, the first error blanks the screen, and the loop dies when the last view that started it unmounts.

Querykeep is the piece that owns that loop inside one process.

## What it does

**One call per key.** A [query](/concepts/lifecycle/) runs at most one cycle at a time. Every reader of that key shares the same result, so ten widgets showing `stop-A` cost one request per interval, not ten.

**One budget per provider.** The client's [admission](/concepts/admission/) caps concurrency, spaces attempt starts, and holds back a provider during a cooldown. A provider that is cooling down does not delay another provider.

**The last success stays.** A failure sets `error` next to the old snapshot instead of replacing it. `receivedAt` tells you how old the data is, and you decide what is too old.

**Polling does not depend on readers.** A query starts when the [owner](/concepts/control/) creates it and stops when the owner pauses or disposes it. Subscribing and unsubscribing never change that.

## What you still write

You write `queryFn`: the function that calls your source and returns a promise. Querykeep does not know HTTP, GraphQL, or your schema.

When the source answers 429, you parse `Retry-After` and pass the delay to `client.cooldown()`. Querykeep records it for the provider. The [rate-limit guide](/guides/rate-limits/) shows the parsing.

Persistence is yours too. You restore a saved snapshot into `initialSnapshot` and write new ones from `snapshots$`, as the [persistence guide](/guides/persist-snapshots/) shows.

## When to use something else

| You need                                                                                                      | Use                      |
| ------------------------------------------------------------------------------------------------------------- | ------------------------ |
| One process polls a rate-limited source, several readers share the result, and the loop outlives any one view | Querykeep                |
| A component cache with stale time, focus or reconnect revalidation, mutations, and React or Vue bindings      | TanStack Query           |
| An RxJS poll that stops when its subscriber unsubscribes and errors the stream when retries run out           | `rx-polling`             |
| A queue of tasks with no snapshot, no key, and no retained last success                                       | `p-queue` with `p-retry` |
| One `setInterval` around one call, with no shared budget                                                      | A timer                  |

## About RxJS

Querykeep uses RxJS internally for scheduling, retries, and its streams, and lists it as a runtime dependency. You do not need to know RxJS to use it: the [Quickstart](/start/quickstart/) only calls `subscribe`. You import from `rxjs` yourself only for `refreshOn$`, `enabled$`, or to combine streams. If you do not want RxJS in your dependency tree at all, TanStack Query core is the closer fit, though it does not share an admission budget across queries.

## Deliberate boundaries

Querykeep stays a single-process, in-memory library. Limits apply inside one client, not across tabs or servers. There is no durable job runner and no storage port. A busy cycle drops extra triggers instead of queueing a trailing one. These are deliberate choices, and [Limits](/concepts/limits/) explains each one.
