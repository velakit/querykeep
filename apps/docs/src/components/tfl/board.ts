import { createQueryClient, exponentialBackoff } from '@velakit/querykeep';
import type { ClientQueryConfig, Query, QueryEvent, QueryState } from '@velakit/querykeep';

import { BUS_COLOR, HttpError, LINE_COLORS, STOPS, fetchArrivals } from './tfl';
import type { Arrival, Board, Stop } from './tfl';

const INTERVAL_MS = 30_000;
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 5 * 60_000;
const REFRESH_LOCK_MS = 5_000;
const DEPARTED_GRACE_MS = 10_000;

type EnabledStream = NonNullable<ClientQueryConfig<Board>['enabled$']>;

interface Slot {
  readonly root: HTMLElement;
  readonly select: HTMLSelectElement;
  readonly rows: HTMLElement[];
  readonly msg: HTMLElement;
  readonly stale: HTMLElement;
  readonly dot: HTMLElement;
  readonly phase: HTMLElement;
  readonly age: HTMLElement;
  readonly detail: HTMLElement;
  readonly error: HTMLElement;
  stop: Stop;
  query?: Query<Board>;
  state?: QueryState<Board>;
  retry?: { readonly number: number; readonly at: number };
  teardown?: () => void;
}

/**
 * `enabled$` only needs `subscribe`. The docs site has no direct rxjs dependency,
 * so the page-visibility gate is a minimal subscribable.
 */
function pageVisible(): EnabledStream {
  const stream = {
    subscribe(observer: { next?: (value: boolean) => void }) {
      const emit = () => observer.next?.(document.visibilityState === 'visible');

      emit();
      document.addEventListener('visibilitychange', emit);

      return { unsubscribe: () => document.removeEventListener('visibilitychange', emit) };
    },
  };

  return stream as unknown as EnabledStream;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;

  return String(error);
}

function seconds(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1_000));

  return s < 90 ? `${s}s` : `${Math.round(s / 60)} min`;
}

function platformLabel(platform: string): string {
  const match = /Platform\s+(\w+)/i.exec(platform);

  return match ? `Plat ${match[1]}` : '';
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Swap a cell's text with a split-flap flip, only when the text changes. */
function setCell(cell: HTMLElement, text: string, title?: string): void {
  if (title !== undefined && cell.title !== title) cell.title = title;

  if (cell.textContent === text) return;

  cell.textContent = text;

  if (reducedMotion.matches) return;

  cell.classList.remove('flip');
  void cell.offsetWidth;
  cell.classList.add('flip');
}

export function mountTflBoard(root: HTMLElement): void {
  let offline = false;
  let requests = 0;
  let cooldownUntil = 0;
  let refreshLockedUntil = 0;

  const client = createQueryClient({
    concurrency: 4,
    providers: { tfl: { concurrency: 2, minIntervalMs: 800 } },
    defaults: {
      intervalMs: INTERVAL_MS,
      timeoutMs: 10_000,
      // Long enough to sit out a TfL cooldown instead of failing with AdmissionTimeoutError.
      admissionTimeoutMs: 90_000,
      retry: {
        maxAttempts: 3,
        delayMs: exponentialBackoff({ baseMs: 2_000, capMs: 10_000, jitter: 'full' }),
        // Retry network errors and 5xx. A 4xx, including 429, waits for the next tick.
        shouldRetry: (error) => !(error instanceof HttpError && error.status < 500),
      },
    },
  });
  const visible$ = pageVisible();

  const count = root.querySelector<HTMLElement>('[data-count]')!;
  const note = root.querySelector<HTMLElement>('[data-note]')!;
  const refreshButton = root.querySelector<HTMLButtonElement>('[data-refresh]')!;
  const offlineToggle = root.querySelector<HTMLInputElement>('[data-offline]')!;
  const clocks = [...root.querySelectorAll<HTMLElement>('[data-clock]')];

  const queryFn =
    (stop: Stop) =>
    async ({ signal }: { signal: AbortSignal }): Promise<Board> => {
      if (offline) throw new Error('Simulated offline: queryFn threw, no request sent');

      requests += 1;
      count.textContent = `${requests} TfL request${requests === 1 ? '' : 's'} this visit`;

      try {
        return await fetchArrivals(stop, signal);
      } catch (error) {
        if (error instanceof HttpError && error.status === 429) {
          const ms = Math.min(MAX_COOLDOWN_MS, error.retryAfterMs ?? DEFAULT_COOLDOWN_MS);

          client.cooldown('tfl', ms);
          cooldownUntil = Math.max(cooldownUntil, Date.now() + ms);
        }

        if (error instanceof TypeError) {
          throw new Error('Network error: cannot reach api.tfl.gov.uk', { cause: error });
        }

        throw error;
      }
    };

  const slots: Slot[] = [...root.querySelectorAll<HTMLElement>('[data-slot]')].map((el) => {
    const select = el.querySelector<HTMLSelectElement>('[data-stop]')!;

    return {
      root: el,
      select,
      rows: [...el.querySelectorAll<HTMLElement>('[data-row]')],
      msg: el.querySelector<HTMLElement>('[data-msg]')!,
      stale: el.querySelector<HTMLElement>('[data-stale]')!,
      dot: el.querySelector<HTMLElement>('[data-dot]')!,
      phase: el.querySelector<HTMLElement>('[data-phase-label]')!,
      age: el.querySelector<HTMLElement>('[data-age]')!,
      detail: el.querySelector<HTMLElement>('[data-detail]')!,
      error: el.querySelector<HTMLElement>('[data-error]')!,
      stop: STOPS.find((stop) => stop.id === select.value) ?? STOPS[0]!,
    };
  });

  function onEvent(slot: Slot, event: QueryEvent<Board>): void {
    if (event.type === 'retryScheduled') {
      slot.retry = { number: event.retryNumber, at: Date.now() + event.delayMs };
    } else if (event.type === 'succeeded' || event.type === 'cycleFailed') {
      slot.retry = undefined;
    }
  }

  function start(slot: Slot): void {
    const query = client.query<Board>({
      key: ['departures', slot.stop.id],
      provider: 'tfl',
      queryFn: queryFn(slot.stop),
      enabled$: visible$,
    });
    const stateSub = query.state$.subscribe((state) => {
      slot.state = state;
      render(slot, Date.now());
    });
    const eventSub = query.events$.subscribe((event) => onEvent(slot, event));

    slot.query = query;
    slot.teardown = () => {
      stateSub.unsubscribe();
      eventSub.unsubscribe();
      query.dispose();
    };
  }

  function switchStop(slot: Slot, id: string): void {
    slot.teardown?.();
    slot.stop = STOPS.find((stop) => stop.id === id) ?? slot.stop;
    slot.state = undefined;
    slot.retry = undefined;
    start(slot);
    syncOptions();
  }

  // One live query per key: a stop shown on one board is disabled in the other pickers.
  function syncOptions(): void {
    const taken = new Set(slots.map((slot) => slot.stop.id));

    for (const slot of slots) {
      for (const option of slot.select.options) {
        option.disabled = option.value !== slot.stop.id && taken.has(option.value);
      }
    }
  }

  function renderRows(slot: Slot, now: number): void {
    const board = slot.state?.snapshot?.data;
    const upcoming: Arrival[] = (board?.arrivals ?? []).filter(
      (arrival) => arrival.expectedAt > now - DEPARTED_GRACE_MS,
    );

    slot.rows.forEach((row, index) => {
      const arrival = upcoming[index];
      const [line, dest, plat, min] = [...row.querySelectorAll<HTMLElement>('.cell')];
      const mark = row.querySelector<HTMLElement>('.mark')!;

      if (!arrival) {
        setCell(line!, '');
        setCell(dest!, '');
        setCell(plat!, '');
        setCell(min!, '');
        mark.style.background = 'transparent';

        return;
      }

      const left = arrival.expectedAt - now;
      const minutes = left < 60_000 ? 'due' : String(Math.floor(left / 60_000));

      mark.style.background =
        slot.stop.mode === 'bus' ? BUS_COLOR : (LINE_COLORS[arrival.lineId] ?? 'transparent');
      setCell(line!, arrival.line, arrival.line);
      setCell(dest!, arrival.destination, `${arrival.destination} · ${arrival.platform}`);
      setCell(plat!, slot.stop.mode === 'tube' ? platformLabel(arrival.platform) : '');
      setCell(min!, minutes);
    });

    const title = slot.msg.querySelector('strong')!;
    const body = slot.msg.querySelector('span')!;
    const state = slot.state;

    if (!state?.snapshot && state?.error !== undefined) {
      slot.msg.hidden = false;
      title.textContent = 'No signal';
      body.textContent = offline
        ? 'Simulated offline. No snapshot yet, so there is nothing to keep on screen.'
        : 'Cannot reach TfL from this browser. The query keeps polling every 30 s.';
    } else if (!state?.snapshot) {
      slot.msg.hidden = false;
      title.textContent = 'Connecting';
      body.textContent = 'Waiting for the first snapshot from TfL.';
    } else if (upcoming.length === 0) {
      slot.msg.hidden = false;
      title.textContent = 'No departures';
      body.textContent = 'TfL reports no predictions for this stop right now.';
    } else {
      slot.msg.hidden = true;
    }
  }

  function renderStatus(slot: Slot, now: number): void {
    const state = slot.state;

    if (!state) return;

    const cooling = cooldownUntil > now;
    let phase: string = state.phase;
    let detail = '';

    if (state.blocked) {
      phase = 'paused';
      detail = 'tab hidden, enabled$ is false';
    } else if (state.phase === 'waiting') {
      detail = cooling ? `TfL cooldown ${seconds(cooldownUntil - now)}` : 'queued for a permit';
    } else if (state.phase === 'backoff' && slot.retry) {
      detail = `retry ${slot.retry.number} of 2 in ${seconds(slot.retry.at - now)}`;
    } else if (state.phase === 'fetching' && slot.retry) {
      detail = `attempt ${slot.retry.number + 1} of 3`;
    } else if (cooling) {
      detail = `TfL cooldown ${seconds(cooldownUntil - now)}`;
    }

    slot.dot.dataset.phase = state.blocked ? 'idle' : state.phase;
    slot.dot.classList.toggle('cooldown', cooling && state.phase === 'waiting');
    slot.phase.textContent = phase;
    slot.age.textContent = state.snapshot
      ? `updated ${seconds(now - state.snapshot.receivedAt)} ago`
      : 'no snapshot yet';
    slot.detail.textContent = detail;
    slot.detail.hidden = detail === '';

    const failed = state.error !== undefined;
    const message = failed
      ? `Last error: ${errorText(state.error)}${state.snapshot ? ' · showing the last good snapshot' : ''}`
      : '';

    slot.error.hidden = !failed;
    slot.error.textContent = message;
    slot.error.title = message;
    slot.stale.hidden = !(failed && state.snapshot);
  }

  function render(slot: Slot, now: number): void {
    renderRows(slot, now);
    renderStatus(slot, now);
  }

  function tick(): void {
    const now = Date.now();
    const clock = new Date(now).toLocaleTimeString('en-GB', { timeZone: 'Europe/London' });

    for (const el of clocks) el.textContent = clock;

    for (const slot of slots) render(slot, now);

    refreshButton.disabled = refreshLockedUntil > now;
  }

  function refreshAll(): void {
    const now = Date.now();

    if (refreshLockedUntil > now) return;

    // A short lock keeps the demo polite to TfL's anonymous rate limit.
    refreshLockedUntil = now + REFRESH_LOCK_MS;
    refreshButton.disabled = true;

    const delivered = slots.filter((slot) => slot.query?.refresh()).length;
    const skipped = slots.length - delivered;

    note.textContent =
      skipped === 0
        ? `refresh() delivered ${delivered} triggers`
        : `refresh() delivered ${delivered}, skipped ${skipped} (busy or paused)`;
  }

  refreshButton.addEventListener('click', refreshAll);
  offlineToggle.addEventListener('change', () => {
    offline = offlineToggle.checked;
    root.classList.toggle('is-offline', offline);
    refreshAll();
  });

  for (const slot of slots) {
    slot.select.addEventListener('change', () => switchStop(slot, slot.select.value));
    start(slot);
  }

  syncOptions();
  tick();

  let timer = window.setInterval(tick, 1_000);

  document.addEventListener('visibilitychange', () => {
    window.clearInterval(timer);

    if (document.visibilityState === 'visible') {
      tick();
      timer = window.setInterval(tick, 1_000);
    }
  });
}
