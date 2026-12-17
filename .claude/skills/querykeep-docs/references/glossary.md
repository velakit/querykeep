# Glossary

Use these terms exactly. The "Not" column lists words that readers will confuse with another concept.

## Core

| Term      | Meaning                                                                                                                             | Not                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| query     | A long-lived object that polls one source for one key and holds its state. Created by `client.query()` or `createQuery()`.          | "request", "fetch", "subscription"     |
| client    | The object from `createQueryClient()`. One registry of keys, one admission coordinator, one set of defaults.                        | "cache", "store", "manager"            |
| key       | The JSON array that identifies a query (`['departures', 'stop-A']`). Its canonical string is `query.key`, from `keyId`.             | "id" (except for the canonical id)     |
| source    | The external thing `queryFn` reads: an HTTP API, a database, a device.                                                              | "backend", "server" (too narrow)       |
| `queryFn` | The function you write. It receives `{ signal }` and returns a promise.                                                             | "fetcher", "loader"                    |
| trigger   | Something that asks for a cycle: the interval timer, `refresh()`, or a `refreshOn$` emission.                                       | "tick" (only for the interval timer)   |
| cycle     | One refresh, from trigger to the end: admission, one or more attempts, backoff between them. At most one cycle per query at a time. | "run", "poll", "request"               |
| attempt   | One call of `queryFn` inside a cycle. `maxAttempts` counts these, including the first.                                              | "retry" (a retry is attempt 2+)        |
| retry     | An attempt after the first in the same cycle.                                                                                       |                                        |
| snapshot  | `{ data, receivedAt }` from the last accepted success.                                                                              | "cache entry", "result"                |
| state     | The `QueryState` envelope: snapshot, error, phase, and the `paused`, `blocked`, `disposed` flags.                                   | "status"                               |
| phase     | One of `idle`, `waiting`, `fetching`, `backoff`.                                                                                    | "status", "stage"                      |
| reader    | Code that subscribes to a query's streams or calls `state()`. Readers never start or stop the query.                                | "consumer" (OK in passing), "observer" |
| owner     | The code that creates the query and decides when to pause or dispose it.                                                            |                                        |

## Admission

| Term          | Meaning                                                                                                                                       | Not                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| admission     | The client's coordinator that decides when a cycle may call `queryFn`. Concurrency, start spacing, per-key exclusion, cooldown, finite queue. | "rate limiter", "throttle"  |
| ticket        | A cycle's place in the admission queue while its phase is `waiting`.                                                                          | "job", "task"               |
| permit        | What a granted ticket holds until the `queryFn` promise settles.                                                                              | "slot" (OK in passing)      |
| provider      | A named group of queries that share limits (`providers: { transport: … }`). Normally one upstream API.                                        | "host", "endpoint"          |
| start spacing | `minIntervalMs`: the minimum gap between two attempt starts for one provider.                                                                 | "rate limit"                |
| cooldown      | `client.cooldown(provider, ms)`: a not-before time for a provider. It only extends.                                                           | "backoff" (that is retries) |
| not-before    | The earliest time the next attempt for a provider may start. Spacing and cooldown both move it.                                               |                             |
| eligible      | A ticket that could start now: capacity is free, its key is free, and its provider's not-before time has passed.                              | "ready" (OK in passing)     |

## Control

| Term         | Meaning                                                                               |
| ------------ | ------------------------------------------------------------------------------------- |
| pause/resume | The manual flag (`paused`). Owner calls only.                                         |
| gate         | `enabled$`, the external flag (`blocked`). Separate from pause.                       |
| `canRun`     | `!paused && !blocked`. Not part of the API; use it in prose only after you define it. |
| busy         | A trigger skip reason: a cycle is already in progress.                                |
| `cannotRun`  | A trigger skip reason: paused, blocked, or not executing.                             |
| dispose      | Ends a query (or every query of a client). Completes the streams and frees the key.   |

## Example domain

All examples use public transit so pages connect. Keep these names:

- Type `Departure = { line: string; destination: string; dueAt: string }`.
- Provider `transport`. Keys `['departures', stopId]`. Stops `'stop-A'`, `'stop-B'`, `'stop-C'`.
- Second provider, when a page needs one that is not rate limited together with `transport`: `weather`, key `['weather', 'city-centre']`, helper `fetchWeather(area, signal)`.
- Helper `fetchDepartures(stopId, signal)`.
- Client variable `client`, query variable `departures` (or `board` for a combined view).

The live demo uses TfL (Transport for London). Name it "TfL" after first use of "Transport for London (TfL)".
