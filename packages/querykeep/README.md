# Querykeep

Shared in-memory snapshots of async sources, with admission and retries.

[Documentation](https://velakit.github.io/querykeep/) · [Live demo](https://velakit.github.io/querykeep/demo/playground/) · [API reference](https://velakit.github.io/querykeep/reference/client/) · [GitHub](https://github.com/velakit/querykeep)

Querykeep polls an asynchronous source on a schedule and keeps the last good result, the error, and the phase in one place. One client shares concurrency, start spacing, and cooldown across all its queries, so many readers in one process can watch a rate-limited source without each running its own timer.

**Use it when**

- A service, worker, dashboard, or SDK polls an API that has a rate limit.
- Several parts of one process need the same data, and one in-flight call per key is enough.
- The last good snapshot must stay on screen through retries and outages.

**Use something else when**

- You want a component cache with stale time, focus refetch, and mutations: use TanStack Query.
- One `setInterval` around one call is enough: use a timer.
- You need a durable job queue or limits across processes: Querykeep is in memory, in one process.

## Install

```sh
npm install @velakit/querykeep
```

`pnpm add @velakit/querykeep`, `yarn add @velakit/querykeep`, and `bun add @velakit/querykeep` also work. Querykeep runs on Node.js 22+, Bun, and browsers with `AbortSignal.any` (Chrome 116, Firefox 124, Safari 17.4).

## Example

```ts
import { createQueryClient } from '@velakit/querykeep';

type Departure = { line: string; destination: string; dueAt: string };

const client = createQueryClient();

const departures = client.query({
  key: ['departures', 'stop-A'],
  intervalMs: 30_000,
  queryFn: async ({ signal }): Promise<Departure[]> => {
    const response = await fetch('https://example.test/stops/stop-A/departures', { signal });
    if (!response.ok) throw new Error(`departures ${response.status}`);
    return (await response.json()) as Departure[];
  },
});

departures.state$.subscribe((state) => {
  console.log(state.phase, state.snapshot?.data, state.error);
});

departures.refresh(); // true when this call started a cycle
departures.dispose(); // stop polling and complete the streams
```

The query starts when you create it. Subscribing does not fetch, and unsubscribing does not stop it.

## Learn more

- [Quickstart](https://velakit.github.io/querykeep/start/quickstart/) — one query, step by step.
- [Share a rate-limited source](https://velakit.github.io/querykeep/start/share-a-source/) — providers, spacing, and cooldown.
- [Concepts](https://velakit.github.io/querykeep/concepts/lifecycle/) — how a query runs and how admission decides.
- [Guides](https://velakit.github.io/querykeep/guides/rate-limits/) — `Retry-After`, persistence, React, Angular, and more.
- [Reference](https://velakit.github.io/querykeep/reference/client/) — every export and option.
- [Contract](https://github.com/velakit/querykeep/blob/main/packages/querykeep/CONTRACT.md) — the normative rules.

## License

[MIT](LICENSE)
