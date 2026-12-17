// Transport for London (TfL) Unified API: anonymous, CORS-enabled, rate limited.

export interface Stop {
  readonly id: string;
  readonly name: string;
  readonly mode: 'tube' | 'bus';
}

export interface Arrival {
  readonly id: string;
  readonly line: string;
  readonly lineId: string;
  readonly destination: string;
  readonly platform: string;
  /** Epoch ms. The board counts down to this between polls. */
  readonly expectedAt: number;
}

export interface Board {
  readonly station: string;
  readonly arrivals: readonly Arrival[];
}

export const STOPS: readonly Stop[] = [
  { id: '940GZZLUKSX', name: "King's Cross St. Pancras", mode: 'tube' },
  { id: '940GZZLUOXC', name: 'Oxford Circus', mode: 'tube' },
  { id: '490013766K', name: 'Trafalgar Sq stop K', mode: 'bus' },
  { id: '940GZZLUWLO', name: 'Waterloo', mode: 'tube' },
  { id: '940GZZLUBNK', name: 'Bank', mode: 'tube' },
  { id: '940GZZLULVT', name: 'Liverpool Street', mode: 'tube' },
  { id: '490013766G', name: 'Trafalgar Sq stop G', mode: 'bus' },
];

export const DEFAULT_STOPS = ['940GZZLUKSX', '940GZZLUOXC', '490013766K'];

export const LINE_COLORS: Readonly<Record<string, string>> = {
  bakerloo: '#b36305',
  central: '#e32017',
  circle: '#ffd300',
  district: '#00782a',
  'hammersmith-city': '#f3a9bb',
  jubilee: '#a0a5a9',
  metropolitan: '#9b0056',
  northern: '#26262b',
  piccadilly: '#1c4fb8',
  victoria: '#0098d4',
  'waterloo-city': '#95cdba',
  elizabeth: '#6950a1',
  dlr: '#00a4a7',
};

export const BUS_COLOR = '#dc241f';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterMs: number | undefined,
  ) {
    super(status === 429 ? 'HTTP 429: rate limited by TfL' : `HTTP ${status} from TfL`);
    this.name = 'HttpError';
  }
}

interface RawPrediction {
  readonly id?: string;
  readonly lineId?: string;
  readonly lineName?: string;
  readonly destinationName?: string;
  readonly towards?: string;
  readonly platformName?: string;
  readonly stationName?: string;
  readonly expectedArrival?: string;
  readonly timeToStation?: number;
}

const SHORT_LINES: Readonly<Record<string, string>> = {
  'Hammersmith & City': 'H & City',
  'Waterloo & City': 'W & City',
};

const STATION_SUFFIX = / (Underground|Rail|DLR) Station$/;

function cleanName(name: string): string {
  return name.replace(STATION_SUFFIX, '').replace(/\s+/g, ' ').trim();
}

/** `Retry-After` is either delta-seconds or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;

  const date = Date.parse(value);

  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/** TfL's gateway also says "Try again in 12 seconds." in the body. */
function parseRetryBody(text: string): number | undefined {
  const match = /try again in (\d+) seconds?/i.exec(text);

  return match ? Number(match[1]) * 1_000 : undefined;
}

export async function fetchArrivals(stop: Stop, signal: AbortSignal): Promise<Board> {
  const response = await fetch(`https://api.tfl.gov.uk/StopPoint/${stop.id}/Arrivals`, {
    signal,
  });

  if (!response.ok) {
    // Retry-After is not a CORS-safelisted header, so a browser may hide it. Fall back to the body.
    const retryAfterMs =
      response.status === 429
        ? (parseRetryAfter(response.headers.get('retry-after')) ??
          parseRetryBody(await response.text().catch(() => '')))
        : undefined;

    throw new HttpError(response.status, retryAfterMs);
  }

  const raw = (await response.json()) as RawPrediction[];
  const received = Date.now();
  const arrivals: Arrival[] = raw.map((item, index) => {
    const parsed = item.expectedArrival ? Date.parse(item.expectedArrival) : Number.NaN;

    return {
      id: item.id ?? String(index),
      line: SHORT_LINES[item.lineName ?? ''] ?? item.lineName ?? '',
      lineId: item.lineId ?? '',
      destination: cleanName(item.destinationName ?? item.towards ?? 'Check front of train'),
      platform: item.platformName ?? '',
      expectedAt: Number.isNaN(parsed) ? received + (item.timeToStation ?? 0) * 1_000 : parsed,
    };
  });

  arrivals.sort((a, b) => a.expectedAt - b.expectedAt);

  // TfL sometimes lists one train twice with near-equal times.
  const unique = arrivals.filter((arrival, index) => {
    const previous = arrivals
      .slice(0, index)
      .findLast(
        (other) =>
          other.lineId === arrival.lineId &&
          other.destination === arrival.destination &&
          other.platform === arrival.platform,
      );

    return !previous || arrival.expectedAt - previous.expectedAt > 30_000;
  });

  return { station: cleanName(raw[0]?.stationName ?? stop.name), arrivals: unique };
}
