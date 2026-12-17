---
title: Pause while the tab is hidden
description: Gate a query on page visibility with enabled$, without touching the manual pause flag.
---

Use this in a browser app that polls while the user looks at it and needs to stop sending requests while the tab is in the background. The `enabled$` gate stops the query on `false` and starts it on `true`.

```ts
import { fromEvent, map, startWith } from 'rxjs';

const visible$ = fromEvent(document, 'visibilitychange').pipe(
  startWith(undefined),
  map(() => document.visibilityState === 'visible'),
);

const departures = client.query({
  key: ['departures', 'stop-A'],
  provider: 'transport',
  enabled$: visible$,
  queryFn: ({ signal }) => fetchDepartures('stop-A', signal),
});
```

`client` and `fetchDepartures` are from [Share a rate-limited source](/start/share-a-source/). Querykeep depends on RxJS; add `rxjs` to your own dependencies when you import from it.

## What happens

`startWith` makes the first value synchronous, so it applies before the first cycle. A tab that opens in the background never starts polling.

When the tab is hidden, `state.blocked` becomes `true`. The running cycle ends, its `signal` aborts, and the phase becomes `idle`. The snapshot stays. When the tab is visible again, a cycle runs at once and the interval timer restarts from that moment.

## Variations

**Also stop while offline.** Combine both conditions into one gate:

```ts
import { combineLatest, fromEvent, map, merge, startWith } from 'rxjs';

const online$ = merge(fromEvent(window, 'online'), fromEvent(window, 'offline')).pipe(
  startWith(undefined),
  map(() => navigator.onLine),
);

const enabled$ = combineLatest([visible$, online$]).pipe(
  map(([visible, online]) => visible && online),
);
```

**One gate for many queries.** Pass the same `visible$` to every query. Each query subscribes on its own and follows the same visibility.

## Pitfalls

- **The gate does not clear a manual pause.** If the user paused updates with `pause()`, a visible tab keeps the query paused. `blocked` and `paused` are separate flags. See [Owners and control](/concepts/control/#the-gate-enabled).
- **No first value, no gate.** Without `startWith`, the gate stays open until the first `visibilitychange`, so a tab that loads hidden polls once.
- **Browser throttling is separate.** Even without a gate, browsers slow timers in hidden tabs. Missed ticks are not replayed. The gate makes the stop deliberate and visible on `state.blocked`.
