import {
  AdmissionClosedError,
  AdmissionOverflowError,
  AdmissionTimeoutError,
} from '@velakit/querykeep';
import type { Query, QueryEvent, QueryState } from '@velakit/querykeep';

import { createBoard, MAX_ATTEMPTS, STOPS } from './setup';
import type { Board, ClientSettings, LineStatus, Provider } from './setup';
import { Lane, TimelineView } from './timeline';
import type { SegmentKind } from './timeline';
import { createUpstream, HttpError, RateLimitedError } from './upstream';
import type { Departure, Upstream } from './upstream';

const LOG_LIMIT = 50;
const RETRY_AFTER_SECONDS = 5;

interface Tracked {
  label: string;
  provider: Provider;
  query: Query<unknown>;
  lane: Lane;
  state: QueryState<unknown> | undefined;
  attempts: number;
  row: Row;
}

interface Row {
  phase: HTMLElement;
  age: HTMLElement;
  data: HTMLElement;
  attempt: HTMLElement;
  error: HTMLElement;
  pause: HTMLButtonElement;
}

type Unsubscribe = { unsubscribe(): void };

function errorName(error: unknown): string {
  if (error === undefined) return '';

  if (error instanceof RateLimitedError) return `429 · Retry-After ${error.retryAfterSeconds}`;

  if (error instanceof HttpError) return `HttpError ${error.status}`;

  if (error instanceof Error) return error.name;

  return String(error);
}

function isAdmissionError(error: unknown): boolean {
  return (
    error instanceof AdmissionTimeoutError ||
    error instanceof AdmissionOverflowError ||
    error instanceof AdmissionClosedError
  );
}

function summarize(data: unknown): string {
  if (Array.isArray(data)) {
    const first = data[0] as Departure | undefined;

    if (!first) return 'no departures';

    const minutes = Math.max(0, Math.round((Date.parse(first.dueAt) - Date.now()) / 60_000));

    return `${first.line} ${first.destination} ${minutes} min`;
  }

  if (data && typeof data === 'object' && 'status' in data) return (data as LineStatus).status;

  return '';
}

function formatAge(ms: number): string {
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;

  if (ms < 120_000) return `${Math.round(ms / 1000)} s`;

  return `${Math.round(ms / 60_000)} min`;
}

export function mountPlayground(root: HTMLElement): void {
  const pick = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const input = (name: string) => pick<HTMLInputElement>(`[name="${name}"]`);
  const started = performance.now();

  const sources: Record<Provider, Upstream> = {
    transport: createUpstream('transport', 7, {
      latencyMs: 800,
      failureRate: 0.1,
      rateLimited: false,
      retryAfterSeconds: 3,
    }),
    alerts: createUpstream('alerts', 11, {
      latencyMs: 500,
      failureRate: 0,
      rateLimited: false,
      retryAfterSeconds: 3,
    }),
  };

  const providerLanes: Record<Provider, Lane> = {
    transport: new Lane('transport', 'provider'),
    alerts: new Lane('alerts', 'provider'),
  };
  const tracked = new Map<string, Tracked>();
  const queryLanes: Lane[] = [];
  const rowList = pick<HTMLOListElement>('[data-rows]');
  const rowTemplate = pick<HTMLTemplateElement>('[data-row-template]');
  const log = pick<HTMLOListElement>('[data-log]');
  const canvas = pick<HTMLCanvasElement>('canvas');
  const applyButton = pick<HTMLButtonElement>('[data-action="apply"]');
  let board: Board | undefined;
  let settings: ClientSettings = readClientSettings();
  let generation = 0;
  let subscriptions: Unsubscribe[] = [];

  // Lanes and rows exist once; each new client rebinds them by label.
  const labels: { label: string; provider: Provider }[] = [
    ...STOPS.map((label) => ({ label, provider: 'transport' as const })),
    { label: 'north', provider: 'alerts' },
  ];

  for (const { label, provider } of labels) {
    const lane = new Lane(label, 'query');
    const fragment = rowTemplate.content.cloneNode(true) as DocumentFragment;
    const element = fragment.querySelector<HTMLElement>('li')!;
    const field = (name: string) => element.querySelector<HTMLElement>(`[data-${name}]`)!;

    field('label').textContent = label;
    field('provider').textContent = provider;
    element.dataset.label = label;
    rowList.append(fragment);
    queryLanes.push(lane);
    tracked.set(label, {
      label,
      provider,
      query: undefined as unknown as Query<unknown>,
      lane,
      state: undefined,
      attempts: 0,
      row: {
        phase: field('phase'),
        age: field('age'),
        data: field('data'),
        attempt: field('attempt'),
        error: field('error'),
        pause: field('pause') as HTMLButtonElement,
      },
    });
  }

  const view = new TimelineView(canvas, [
    ...queryLanes,
    providerLanes.transport,
    providerLanes.alerts,
  ]);

  // Settings

  function readClientSettings(): ClientSettings {
    return {
      concurrency: input('concurrency').valueAsNumber,
      transportConcurrency: input('transportConcurrency').valueAsNumber,
      minIntervalMs: input('minIntervalMs').valueAsNumber,
      intervalMs: input('intervalSeconds').valueAsNumber * 1000,
    };
  }

  function showValue(element: HTMLInputElement): void {
    const output = root.querySelector<HTMLOutputElement>(`output[for="${element.id}"]`);

    if (!output) return;

    const value = element.valueAsNumber;
    const unit = element.dataset.unit ?? '';

    output.textContent = `${value}${unit}`;
  }

  function isDirty(): boolean {
    const next = readClientSettings();

    return (Object.keys(next) as (keyof ClientSettings)[]).some(
      (key) => next[key] !== settings[key],
    );
  }

  for (const element of root.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
    showValue(element);
    element.addEventListener('input', () => {
      showValue(element);

      if (element.closest('[data-group="client"]')) {
        applyButton.dataset.dirty = String(isDirty());
      } else {
        applySourceSettings();
      }
    });
  }

  function applySourceSettings(): void {
    sources.transport.settings.latencyMs = input('latencyMs').valueAsNumber;
    sources.alerts.settings.latencyMs = Math.round(input('latencyMs').valueAsNumber * 0.6);
    sources.transport.settings.failureRate = input('failurePercent').valueAsNumber / 100;
    sources.transport.settings.rateLimited = input('rateLimited').checked;
  }

  input('rateLimited').addEventListener('change', () => {
    applySourceSettings();
    addLog(
      'source',
      input('rateLimited').checked
        ? 'transport now answers 429, Retry-After 3'
        : 'transport rate limit lifted',
      'client',
    );
  });

  // Client lifecycle

  function start(): void {
    settings = readClientSettings();
    generation += 1;
    board = createBoard(settings, sources);
    applyButton.dataset.dirty = 'false';

    if (generation > 1) view.restarts.push(performance.now());

    pick('[data-client-summary]').textContent =
      `client #${generation} · concurrency ${settings.concurrency} · transport ` +
      `${settings.transportConcurrency} / ${settings.minIntervalMs} ms · every ` +
      `${settings.intervalMs / 1000} s`;
    addLog(
      'client',
      `created: concurrency ${settings.concurrency}, transport { concurrency: ` +
        `${settings.transportConcurrency}, minIntervalMs: ${settings.minIntervalMs} }`,
      'client',
    );

    for (const { query, label } of board.queries) {
      const item = tracked.get(label)!;

      item.query = query;
      item.attempts = 0;
      subscriptions.push(
        query.state$.subscribe((state) => onState(item, state)),
        query.events$.subscribe((event) => onEvent(item, event)),
      );
    }
  }

  function stop(): void {
    if (!board) return;

    // Dispose while still subscribed, so the lanes close their open segments.
    board.client.dispose();

    for (const subscription of subscriptions) subscription.unsubscribe();

    subscriptions = [];
    board = undefined;
    addLog('client', 'disposed', 'client');
  }

  // Streams

  function segmentFor(state: QueryState<unknown>): SegmentKind | undefined {
    if (state.disposed) return undefined;

    if (state.phase !== 'idle') return state.phase;

    return state.paused ? 'paused' : undefined;
  }

  function onState(item: Tracked, state: QueryState<unknown>): void {
    const previous = item.state;

    if (state.phase === 'waiting' && previous?.phase !== 'backoff') item.attempts = 0;

    item.state = state;
    item.lane.set(segmentFor(state), performance.now());
    renderRow(item);
    requestDiscreteRender();
  }

  function onEvent(item: Tracked, event: QueryEvent<unknown>): void {
    const at = performance.now();
    let detail = '';

    switch (event.type) {
      case 'attemptStarted': {
        item.attempts += 1;
        detail = `attempt ${item.attempts}/${MAX_ATTEMPTS}`;

        const spacing = item.provider === 'transport' ? settings.minIntervalMs : 0;

        if (spacing > 0) {
          providerLanes[item.provider].span('spacing', at, at + spacing);
        }

        break;
      }
      case 'succeeded':
        item.lane.mark('success', at);
        detail = summarize(event.snapshot.data);
        break;
      case 'attemptFailed':
        detail = errorName(event.error);

        if (event.error instanceof RateLimitedError) {
          // The queryFn has called client.cooldown(); mirror it on the provider lane.
          const until = at + event.error.retryAfterSeconds * 1000;

          item.lane.mark('ratelimit', at);
          providerLanes[item.provider].span('cooldown', at, until);
        } else {
          item.lane.mark('failure', at);
        }

        break;
      case 'retryScheduled':
        detail = `retry ${event.retryNumber} in ${event.delayMs} ms`;
        break;
      case 'cycleFailed':
        if (event.error instanceof AdmissionClosedError) return;

        if (isAdmissionError(event.error)) item.lane.mark('failure', at);

        detail =
          errorName(event.error) + (item.query.state().snapshot ? ', snapshot kept' : ', no data');
        break;
      case 'triggerSkipped':
        item.lane.mark('skip', at);
        detail = event.reason;
        break;
      case 'triggerError':
        detail = errorName(event.error);
        break;
    }

    addLog(item.query.key, `${event.type}${detail ? ` · ${detail}` : ''}`, event.type);
    requestDiscreteRender();
  }

  // Rendering

  function renderRow(item: Tracked): void {
    const state = item.state;

    if (!state) return;

    const phase = state.phase === 'idle' && state.paused ? 'paused' : state.phase;

    item.row.phase.textContent = phase;
    item.row.phase.dataset.phase = phase;
    item.row.attempt.textContent = item.attempts
      ? `attempt ${item.attempts}/${MAX_ATTEMPTS}`
      : 'no attempt yet';
    item.row.error.textContent = errorName(state.error) || '–';
    item.row.error.title = state.error instanceof Error ? state.error.message : '';
    item.row.error.dataset.empty = String(state.error === undefined);
    item.row.data.textContent = state.snapshot ? summarize(state.snapshot.data) : 'no snapshot yet';
    item.row.pause.textContent = state.paused ? 'Resume' : 'Pause';
    item.row.pause.setAttribute('aria-pressed', String(state.paused));
  }

  function renderAges(): void {
    const wall = Date.now();

    for (const item of tracked.values()) {
      const snapshot = item.state?.snapshot;

      item.row.age.textContent = snapshot ? formatAge(wall - snapshot.receivedAt) : '–';
    }
  }

  // Permits in use per provider, from the phases the queries publish.
  function renderProviders(): void {
    for (const provider of ['transport', 'alerts'] as const) {
      let active = 0;

      for (const item of tracked.values()) {
        if (item.provider === provider && item.state?.phase === 'fetching') active += 1;
      }

      const limit = provider === 'transport' ? settings.transportConcurrency : 1;

      providerLanes[provider].meta = `${active}/${limit}`;
    }
  }

  let lastText = 0;

  function render(): void {
    const now = performance.now();

    renderProviders();
    view.draw(now);

    if (now - lastText > 200) {
      lastText = now;
      renderAges();
      pick('[data-clock]').textContent = clock(now - started);

      let fetching = 0;
      let waiting = 0;

      for (const item of tracked.values()) {
        if (item.state?.phase === 'fetching') fetching += 1;

        if (item.state?.phase === 'waiting') waiting += 1;
      }

      pick('[data-inflight]').textContent = String(fetching);
      pick('[data-waiting]').textContent = String(waiting);
    }
  }

  function clock(ms: number): string {
    const total = Math.floor(ms / 1000);

    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function addLog(key: string, text: string, type: string): void {
    const item = document.createElement('li');
    const time = document.createElement('time');
    const keyElement = document.createElement('code');
    const body = document.createElement('span');

    item.dataset.type = type;
    time.textContent = `+${((performance.now() - started) / 1000).toFixed(1)}`;
    keyElement.textContent = key;
    body.textContent = text;
    item.append(time, keyElement, body);
    log.prepend(item);

    while (log.children.length > LOG_LIMIT) log.lastElementChild?.remove();
  }

  // Animation loop: rAF while visible, 1 Hz when reduced motion is on.

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = true;
  let frame = 0;
  let tick = 0;

  function schedule(): void {
    if (!onScreen || document.hidden || frame || tick) return;

    if (reducedMotion.matches) {
      tick = window.setTimeout(() => {
        tick = 0;
        render();
        schedule();
      }, 1000);
    } else {
      frame = requestAnimationFrame(() => {
        frame = 0;
        render();
        schedule();
      });
    }
  }

  function halt(): void {
    cancelAnimationFrame(frame);
    clearTimeout(tick);
    frame = 0;
    tick = 0;
  }

  let discretePending = false;

  function requestDiscreteRender(): void {
    if (!reducedMotion.matches || discretePending || !onScreen) return;

    discretePending = true;
    queueMicrotask(() => {
      discretePending = false;
      render();
    });
  }

  const intersection = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;

    if (onScreen) schedule();
    else halt();
  });
  let laneWidth = 0;
  const resize = new ResizeObserver(() => {
    const width = canvas.parentElement!.clientWidth;

    if (width === laneWidth) return;

    laneWidth = width;
    view.resize(width);
    view.readTheme(root);
    render();
  });
  const theme = new MutationObserver(() => {
    view.readTheme(root);
    render();
  });
  const onVisibility = () => (document.hidden ? halt() : schedule());
  const onMotion = () => {
    halt();
    schedule();
  };

  intersection.observe(root);
  resize.observe(canvas.parentElement!);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', onVisibility);
  reducedMotion.addEventListener('change', onMotion);

  // Controls

  root.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-action]');

    if (!target) return;

    const label = target.closest<HTMLElement>('[data-label]')?.dataset.label;
    const item = label ? tracked.get(label) : undefined;

    switch (target.dataset.action) {
      case 'apply':
        stop();
        start();
        break;
      case 'refresh-all':
        for (const each of tracked.values()) each.query.refresh();

        break;
      case 'send-429':
        sources.transport.send429(RETRY_AFTER_SECONDS);
        addLog(
          'source',
          `next transport response: 429, Retry-After ${RETRY_AFTER_SECONDS}`,
          'client',
        );
        break;
      case 'pause':
        if (item?.state?.paused) item.query.resume();
        else item?.query.pause();

        break;
      case 'refresh':
        item?.query.refresh();
        break;
    }
  });

  // Dispose on navigation. A page restored from the back-forward cache gets a new client.
  window.addEventListener('pagehide', () => {
    halt();
    stop();
  });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted || board) return;

    start();
    schedule();
  });

  applySourceSettings();
  view.readTheme(root);
  start();
  schedule();
}
