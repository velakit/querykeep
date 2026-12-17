---
title: Combine queries
description: Build one board from several queries with combineLatest over select views.
---

Use this when one screen shows data from several queries, such as a board that merges the departures of two stops. Querykeep has no combined-query type. Each stop stays its own query, and you combine their views with RxJS.

```ts
import { combineLatest, map } from 'rxjs';

const stops = ['stop-A', 'stop-B'];

const board$ = combineLatest(
  stops.map((stopId) => departuresFor(stopId).select((state) => state.snapshot?.data)),
).pipe(
  map((lists) =>
    lists.flatMap((list) => list ?? []).toSorted((a, b) => a.dueAt.localeCompare(b.dueAt)),
  ),
);

board$.subscribe((board) => renderBoard(board));
```

`departuresFor` is the helper from [Share one query across modules](/guides/share-a-query/). `renderBoard` stands for your UI code. Querykeep depends on RxJS; add `rxjs` to your own dependencies when you import from it.

## What happens

`combineLatest` emits after every input has emitted once, then again whenever any input emits. Each `select` view delivers the current value on subscribe, so `board$` emits at once, with an empty board if no stop has data yet.

Each view only emits when its stop's `data` reference changes. A phase change or a retry does not rebuild the board. A new success does, even when the departures are equal, because `fetchDepartures` parses a new array every time.

Each stop keeps its own cycle, admission ticket, and error. A 429 on one stop does not hide the other stop's departures.

## Variations

**Show a warning when any stop fails.**

```ts
const anyError$ = combineLatest(
  stops.map((stopId) => departuresFor(stopId).select((state) => state.error !== undefined)),
).pipe(map((flags) => flags.some(Boolean)));
```

**Refresh the whole board.** `board$` is not a query and has no `refresh()`. Call `refresh()` on each query; each call returns whether it started a cycle.

## Pitfalls

- **Project to stored references or primitives.** A `select` that builds a new array, such as `state.snapshot?.data.filter(...)`, emits on every state change. Filter after `combineLatest` instead, as above.
- **A disposed query keeps its last value.** Its view completes, and `combineLatest` keeps using the last value it delivered. Rebuild `board$` when the set of stops changes.
