/**
 * A fake HTTP source that runs in the browser. It returns real `Response` objects so the
 * `queryFn` reads like production code: status codes, `Retry-After`, and `json()`.
 *
 * Failures are spaced evenly, not random: a 25% failure rate fails exactly every fourth
 * response. Only latency has jitter, from a seeded generator, so runs repeat.
 */

export interface Departure {
  line: string;
  destination: string;
  dueAt: string;
}

export interface UpstreamSettings {
  /** Mean response time. Each response varies by up to ±35%. */
  latencyMs: number;
  /** 0..1. Share of responses that are `503`. */
  failureRate: number;
  /** While true, every response is `429` with `Retry-After: retryAfterSeconds`. */
  rateLimited: boolean;
  retryAfterSeconds: number;
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = 'HttpError';
  }
}

export class RateLimitedError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`HTTP 429, Retry-After ${retryAfterSeconds}`);
    this.name = 'RateLimitedError';
  }
}

export interface Upstream {
  readonly name: string;
  readonly settings: UpstreamSettings;
  fetch(path: string, init: { signal: AbortSignal }): Promise<Response>;
  /** The next response is `429` with this `Retry-After`, then the source recovers. */
  send429(retryAfterSeconds: number): void;
}

const LINES = ['N3', '12', '27', '88', 'X4', '5'];
const DESTINATIONS = ['Harbour', 'Old Town', 'Airport', 'University', 'Depot', 'Riverside'];

function seeded(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createUpstream(name: string, seed: number, settings: UpstreamSettings): Upstream {
  const random = seeded(seed);
  let forced: number[] = [];
  let failureCredit = 0;

  function respond(path: string): Response {
    const forcedRetryAfter = forced.shift();

    if (forcedRetryAfter !== undefined || settings.rateLimited) {
      return new Response(null, {
        status: 429,
        headers: { 'Retry-After': String(forcedRetryAfter ?? settings.retryAfterSeconds) },
      });
    }

    failureCredit += settings.failureRate;

    if (failureCredit >= 1 - 1e-9) {
      failureCredit -= 1;

      return new Response(null, { status: 503 });
    }

    if (path.startsWith('/line-status/')) {
      const status = random() < 0.8 ? 'Good service' : 'Minor delays';

      return Response.json({ line: path.slice('/line-status/'.length), status });
    }

    const now = Date.now();
    const body: Departure[] = Array.from({ length: 3 }, (_, index) => ({
      line: LINES[Math.floor(random() * LINES.length)]!,
      destination: DESTINATIONS[Math.floor(random() * DESTINATIONS.length)]!,
      dueAt: new Date(now + (index * 4 + 1 + Math.floor(random() * 4)) * 60_000).toISOString(),
    }));

    return Response.json(body);
  }

  return {
    name,
    settings,
    fetch(path, { signal }) {
      return new Promise<Response>((resolve, reject) => {
        if (signal.aborted) {
          reject(signal.reason);

          return;
        }

        const jitter = (random() * 2 - 1) * 0.35;
        const delay = Math.max(40, settings.latencyMs * (1 + jitter));
        const onAbort = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        // The status is decided when the response arrives, so "Send 429" hits the next one.
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve(respond(path));
        }, delay);

        signal.addEventListener('abort', onAbort, { once: true });
      });
    },
    send429(retryAfterSeconds) {
      forced = [...forced, retryAfterSeconds];
    },
  };
}
