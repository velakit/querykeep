---
title: Persist snapshots
description: Restore a saved snapshot before the first fetch, and save every new one from snapshots$.
---

Use this when a reload needs to show the last known departures at once, instead of an empty board until the first response arrives. Querykeep has no storage of its own: you restore into `initialSnapshot` and save from `snapshots$`.

```ts
import type { Snapshot } from '@velakit/querykeep';

type Departure = { line: string; destination: string; dueAt: string };

const key = ['departures', 'stop-A'];
const storageKey = `querykeep:${JSON.stringify(key)}`;

function readSnapshot(): Snapshot<Departure[]> | undefined {
  const raw = localStorage.getItem(storageKey);

  return raw === null ? undefined : (JSON.parse(raw) as Snapshot<Departure[]>);
}

const departures = client.query({
  key,
  provider: 'transport',
  initialSnapshot: readSnapshot(),
  queryFn: ({ signal }) => fetchDepartures('stop-A', signal),
});

departures.snapshots$.subscribe((snapshot) => {
  localStorage.setItem(storageKey, JSON.stringify(snapshot));
});
```

`client` and `fetchDepartures` are from [Share a rate-limited source](/start/share-a-source/).

## What happens

The query starts with the restored snapshot in `state.snapshot`, so the first render shows the saved departures. `receivedAt` keeps its saved value, so the board can show how old they are. The first cycle starts at once as usual. Its success replaces the snapshot and the timestamp.

`snapshots$` delivers the latest snapshot on subscribe, then each success. The restored snapshot is the first value, so it is written back once. Failures never reach `snapshots$`, so a failed cycle never overwrites good data in storage.

## Variations

**Asynchronous storage.** An `async` function passed to `subscribe` does not wait for the previous write, so two writes can finish out of order. `concatMap` from RxJS runs one write at a time:

```ts
import { concatMap } from 'rxjs';

departures.snapshots$
  .pipe(concatMap((snapshot) => store.put(departures.key, snapshot)))
  .subscribe({ error: (error) => console.error('snapshot write failed', error) });
```

`store.put` stands for your storage call, for example an IndexedDB wrapper. A failed write errors this pipe only. The query keeps running.

## Pitfalls

- **Validate what you read.** Stored data can come from an older version of your app. An invalid `receivedAt` makes `client.query()` throw `Invalid initialSnapshot.receivedAt`. Return `undefined` for anything you cannot trust.
- **Payloads are not encoded for you.** Querykeep keeps `data` as the reference `queryFn` returned. A `Date` or a `Map` in it does not survive `JSON.stringify` unchanged. Encode and decode it yourself.
- **Dispose does not flush.** `dispose()` completes `snapshots$`. A write that is still running finishes or fails on its own, and stored data is not deleted.
- **Save `receivedAt`, not elapsed time.** `receivedAt` is wall-clock time and means the same thing after a reload.
