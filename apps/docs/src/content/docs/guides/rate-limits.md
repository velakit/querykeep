---
title: Retry after a 429
description: Parse Retry-After and hold back one provider without stopping the others.
---

Use this when your source answers `429 Too Many Requests` with a `Retry-After` header and you want every query that uses that source to wait, while queries for other sources keep running.

```ts
import { createQueryClient } from '@velakit/querykeep';

type Departure = { line: string; destination: string; dueAt: string };

const client = createQueryClient({
  providers: { transport: { concurrency: 2, minIntervalMs: 1_000 } },
});

const MAX_COOLDOWN_MS = 3_600_000;

/** Retry-After is either delay-seconds or an HTTP date. */
function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (header === null || header.trim() === '') return undefined;

  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(header) - now;

  if (Number.isNaN(ms)) return undefined;

  return Math.min(Math.max(0, ms), MAX_COOLDOWN_MS);
}

class RateLimitedError extends Error {
  constructor(readonly delayMs: number) {
    super(`rate limited for ${delayMs} ms`);
  }
}

async function fetchDepartures(stopId: string, signal: AbortSignal): Promise<Departure[]> {
  const response = await fetch(`https://api.example.com/stops/${stopId}/departures`, { signal });

  if (response.status === 429) {
    const delayMs = retryAfterMs(response.headers.get('retry-after')) ?? 5_000;

    client.cooldown('transport', delayMs);
    throw new RateLimitedError(delayMs);
  }

  if (!response.ok) throw new Error(`departures ${response.status}`);

  return (await response.json()) as Departure[];
}

const departures = client.query({
  key: ['departures', 'stop-A'],
  provider: 'transport',
  queryFn: ({ signal }) => fetchDepartures('stop-A', signal),
});
```

## What happens

`client.cooldown('transport', delayMs)` moves the provider's not-before time. From then on, no attempt for a `transport` query starts until the delay has passed, including retries and other stops. Queries for other providers are not affected.

The query that got the 429 sees `phase: 'backoff'` and a `RateLimitedError` on `state.error`, with its previous snapshot still in place. After the retry delay it moves to `waiting` and stays there until the cooldown ends. Then the retry runs, and a success clears the error. [Admission](/concepts/admission/#a-429-on-one-provider) shows this on a timeline.

## Variations

**Do not retry a 429 in the same cycle.** End the cycle and let the next interval tick try again. That tick also waits for the cooldown.

```ts
const departures = client.query({
  key: ['departures', 'stop-A'],
  provider: 'transport',
  retry: { shouldRetry: (error) => !(error instanceof RateLimitedError) },
  queryFn: ({ signal }) => fetchDepartures('stop-A', signal),
});
```

**Back off on 503 too.** Some sources send `Retry-After` with `503 Service Unavailable`. Check both statuses before you call `cooldown`.

## Pitfalls

- **Throw after `cooldown`.** If `queryFn` returns instead, the cycle counts the response as a success and replaces the snapshot.
- **A cooldown longer than `admissionTimeoutMs`.** A retry waits in admission for at most `admissionTimeoutMs`, 30 seconds by default. If the cooldown is longer, the cycle ends with `AdmissionTimeoutError` and the snapshot stays. Raise `admissionTimeoutMs` on the provider's queries, or use the `shouldRetry` variation above.
- **Cooldown only extends.** A shorter `Retry-After` that arrives after a longer one does not shorten the wait.
- **Queries need the `provider` option.** A query without `provider` ignores provider cooldowns.
- **Range.** `cooldown` throws `Invalid delayMs` for a value above 2147483647. Clamp what you parse, as `retryAfterMs` does above.
