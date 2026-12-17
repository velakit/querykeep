---
title: Share one query across modules
description: Get the live query for a key, or create it, so every module reads the same polling loop.
---

Use this when several modules need the same data, such as a departures board and a "next train" badge for one stop, and you want them to share one polling loop instead of each creating its own. A second `client.query()` with the same key throws, so look the query up first.

```ts
import { createQueryClient } from '@velakit/querykeep';
import type { Query } from '@velakit/querykeep';

type Departure = { line: string; destination: string; dueAt: string };

export const client = createQueryClient({
  providers: { transport: { concurrency: 2, minIntervalMs: 1_000 } },
});

export function departuresFor(stopId: string): Query<Departure[]> {
  const key = ['departures', stopId];

  return (
    client.get<Departure[]>(key) ??
    client.query({
      key,
      provider: 'transport',
      queryFn: ({ signal }) => fetchDepartures(stopId, signal),
    })
  );
}
```

`fetchDepartures` is the helper from the [Quickstart](/start/quickstart/). Every module calls `departuresFor('stop-A')` and reads the result. Here `renderBadge` stands for your UI code:

```ts
departuresFor('stop-A')
  .select((state) => state.snapshot?.data[0])
  .subscribe((next) => renderBadge(next));
```

## What happens

The first call creates the query and starts polling. Later calls with the same stop get the same `Query` object back, so there is one cycle per interval no matter how many modules read it. `client.get()` compares canonical keys, so `query.key` is the same string that `keyId(['departures', 'stop-A'])` returns.

After the query is disposed, `client.get()` returns `undefined` again, and the next `departuresFor()` call creates a fresh query.

## Pitfalls

- **The type argument is not checked.** `client.get<Departure[]>(key)` trusts you. Create and look up each key in one function, as above, so the type and the key cannot drift apart.
- **Readers must not dispose.** Every module gets the same object, so a `dispose()` in one module ends polling for all of them. Leave `pause()`, `resume()`, and `dispose()` to the module that owns the client. See [Owners and control](/concepts/control/).
- **Re-entry during creation.** `client.get()` returns `undefined` while `client.query()` for that key is still running. If code that runs during creation, such as an `enabled$` subscription, calls `departuresFor()` for the same stop, the inner `client.query()` throws `Duplicate query key`.
