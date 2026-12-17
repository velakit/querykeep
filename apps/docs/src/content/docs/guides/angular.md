---
title: Use with Angular
description: Own the client in a root service and read queries with the async pipe or a signal.
---

Use this to show a query in an Angular app. A root service owns the client and its queries. Components read them with the `async` pipe, which subscribes when the view is created and unsubscribes when it is destroyed. Polling continues across route changes, because components are only readers.

```ts
import { Injectable } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { createQueryClient } from '@velakit/querykeep';
import type { Query } from '@velakit/querykeep';

type Departure = { line: string; destination: string; dueAt: string };

@Injectable({ providedIn: 'root' })
export class DeparturesService implements OnDestroy {
  private readonly client = createQueryClient({
    providers: { transport: { concurrency: 2, minIntervalMs: 1_000 } },
  });

  departures(stopId: string): Query<Departure[]> {
    const key = ['departures', stopId];

    return (
      this.client.get<Departure[]>(key) ??
      this.client.query({
        key,
        provider: 'transport',
        queryFn: ({ signal }) => fetchDepartures(stopId, signal),
      })
    );
  }

  ngOnDestroy(): void {
    this.client.dispose();
  }
}
```

`fetchDepartures` is the helper from the [Quickstart](/start/quickstart/). The component reads the query:

```ts
import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';

@Component({
  selector: 'app-stop-board',
  imports: [AsyncPipe],
  template: `
    @if (departures.state$ | async; as state) {
      @if (state.error) {
        <p role="status">Showing older departures.</p>
      }
      <ul>
        @for (departure of state.snapshot?.data ?? []; track departure.line + departure.dueAt) {
          <li>{{ departure.line }} to {{ departure.destination }}</li>
        }
      </ul>
    }
  `,
})
export class StopBoardComponent {
  readonly departures = inject(DeparturesService).departures('stop-A');
}
```

## What happens

The first component that asks for `stop-A` creates the query, and polling starts. Every later component gets the same query. The `async` pipe renders the current state at once, because `state$` delivers it on subscribe, then re-renders on each change. Leaving the route unsubscribes the pipe and leaves the query running.

The client is disposed when the root injector is destroyed, which ends every query.

## Variations

**Read a signal instead of an observable.** `state$` delivers its first value synchronously, so `toSignal` can require it:

```ts
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-next-departure',
  template: `<p>Next: {{ state().snapshot?.data[0]?.line ?? '…' }}</p>`,
})
export class NextDepartureComponent {
  private readonly departures = inject(DeparturesService).departures('stop-A');
  readonly state = toSignal(this.departures.state$, { requireSync: true });
}
```

## Pitfalls

- **Keep `pause`, `resume`, and `dispose` in the service.** A component that disposes a shared query ends it for every other component.
- **Do not call `select()` in a template.** Each call creates a new view. Create the view once in a field and bind to that field.
