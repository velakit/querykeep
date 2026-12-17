import { createQueryClient, exponentialBackoff } from '@velakit/querykeep';
import type { Query, QueryClient } from '@velakit/querykeep';

import { HttpError, RateLimitedError } from './upstream';
import type { Departure, Upstream } from './upstream';

/** Fixed when the client is created. Changing one means a new client. */
export interface ClientSettings {
  concurrency: number;
  transportConcurrency: number;
  minIntervalMs: number;
  intervalMs: number;
}

export type Provider = 'transport' | 'alerts';

export interface LineStatus {
  line: string;
  status: string;
}

export interface Board {
  client: QueryClient;
  queries: { query: Query<unknown>; provider: Provider; label: string }[];
}

export const STOPS = ['stop-A', 'stop-B', 'stop-C', 'stop-D'];
/** Matches `retry.maxAttempts` below. */
export const MAX_ATTEMPTS = 3;

export function createBoard(settings: ClientSettings, sources: Record<Provider, Upstream>): Board {
  const client = createQueryClient({
    concurrency: settings.concurrency,
    providers: {
      transport: {
        concurrency: settings.transportConcurrency,
        minIntervalMs: settings.minIntervalMs,
      },
      alerts: { concurrency: 1 },
    },
    defaults: {
      intervalMs: settings.intervalMs,
      timeoutMs: 4_000,
      admissionTimeoutMs: 12_000,
      retry: {
        maxAttempts: 3,
        delayMs: exponentialBackoff({ baseMs: 600, capMs: 2_400, jitter: 'none' }),
      },
    },
  });

  async function get<T>(provider: Provider, path: string, signal: AbortSignal): Promise<T> {
    const response = await sources[provider].fetch(path, { signal });

    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After') ?? '5');

      client.cooldown(provider, seconds * 1_000);
      throw new RateLimitedError(seconds);
    }

    if (!response.ok) throw new HttpError(response.status);

    return (await response.json()) as T;
  }

  const departures = STOPS.map((stopId) =>
    client.query<Departure[]>({
      key: ['departures', stopId],
      provider: 'transport',
      queryFn: ({ signal }) => get('transport', `/departures/${stopId}`, signal),
    }),
  );
  const lineStatus = client.query<LineStatus>({
    key: ['line-status', 'north'],
    provider: 'alerts',
    queryFn: ({ signal }) => get('alerts', '/line-status/north', signal),
  });

  return {
    client,
    queries: [
      ...departures.map((query, index) => ({
        query: query as Query<unknown>,
        provider: 'transport' as const,
        label: STOPS[index]!,
      })),
      { query: lineStatus as Query<unknown>, provider: 'alerts', label: 'north' },
    ],
  };
}
