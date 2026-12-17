---
title: Use with React
description: Read a query from React components with a small hook, and keep ownership outside the component tree.
---

Use this to render a query in React. Querykeep has no React package. A hook of a few lines subscribes to `state$`, and the query itself lives outside the component tree, so mounting and unmounting components never starts or stops polling.

```ts
import { useEffect, useState } from 'react';
import type { Query, QueryState } from '@velakit/querykeep';

export function useQueryState<T>(query: Query<T>): QueryState<T> {
  const [state, setState] = useState(() => query.state());

  useEffect(() => {
    const subscription = query.state$.subscribe(setState);

    return () => subscription.unsubscribe();
  }, [query]);

  return state;
}
```

Create the query in a module, not in a component, and read it from any component:

```tsx
const departures = departuresFor('stop-A');

export function StopBoard() {
  const { snapshot, error } = useQueryState(departures);

  if (!snapshot) return <p>Loading departures…</p>;

  return (
    <>
      {error !== undefined && <p role="status">Showing older departures.</p>}
      <ul>
        {snapshot.data.map((departure) => (
          <li key={`${departure.line}-${departure.dueAt}`}>
            {departure.line} to {departure.destination}
          </li>
        ))}
      </ul>
    </>
  );
}
```

`departuresFor` is the helper from [Share one query across modules](/guides/share-a-query/).

## What happens

`useState` starts from `query.state()`, so the first render already has the current snapshot. The effect subscribes to `state$`, which delivers the current state and then each change. On unmount the effect unsubscribes. The query keeps polling, because readers do not control it.

A failed cycle keeps the old snapshot and sets `error`, so the board keeps its departures and shows a notice instead of going blank.

## Variations

**Re-render only when one value changes.** A `select` view emits only when its projection changes:

```ts
import { useEffect, useMemo, useState } from 'react';

export function useQueryValue<T, R>(query: Query<T>, project: (state: QueryState<T>) => R): R {
  const view = useMemo(() => query.select(project), [query, project]);
  const [value, setValue] = useState(() => project(query.state()));

  useEffect(() => {
    const subscription = view.subscribe((next) => setValue(() => next));

    return () => subscription.unsubscribe();
  }, [view]);

  return value;
}
```

Pass a `project` function defined outside the component, or wrap it in `useCallback`. A new function on every render creates a new view on every render.

## Pitfalls

- **Do not create or dispose queries in components.** In development, React Strict Mode runs effects twice. A component that creates a query in an effect and disposes it on cleanup ends up with a disposed query, or a `Duplicate query key` error. Keep the owner in a module, or in a provider at the root of the app.
- **Do not pass `query.state` to `useSyncExternalStore`.** It returns a new copy on every call, so React sees a change on every check and renders in a loop. The `useState` hook above avoids that.
- **Treat `data` as read-only.** Every component receives the same payload reference. Sort or filter into a new array.
