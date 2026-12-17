/**
 * Scrolling timing lanes on a canvas: the live version of `TimingLanes.astro`.
 * Times are `performance.now()` milliseconds. Colors come from the theme's CSS variables.
 */

export type SegmentKind = 'waiting' | 'fetching' | 'backoff' | 'paused' | 'cooldown' | 'spacing';
export type MarkKind = 'success' | 'failure' | 'ratelimit' | 'skip';

interface Segment {
  kind: SegmentKind;
  start: number;
  end: number | undefined;
}

interface Mark {
  kind: MarkKind;
  at: number;
}

export class Lane {
  readonly segments: Segment[] = [];

  readonly marks: Mark[] = [];

  private open: Segment | undefined;

  /** Short text drawn after the label, such as `2/2` for a provider. */
  meta = '';

  constructor(
    readonly label: string,
    readonly group: 'query' | 'provider',
  ) {}

  /** Close the open segment and open one of `kind`, or none for `undefined`. */
  set(kind: SegmentKind | undefined, at: number): void {
    if (this.open?.kind === kind) return;

    if (this.open) this.open.end = at;

    this.open = kind === undefined ? undefined : { kind, start: at, end: undefined };

    if (this.open) this.segments.push(this.open);

    this.trim();
  }

  /** A closed segment, possibly in the future (cooldown, start spacing). */
  span(kind: SegmentKind, start: number, end: number): void {
    const last = this.segments.findLast((segment) => segment.kind === kind);

    // Not-before only extends, so merge overlapping spans into one bar.
    if (last && last.end !== undefined && start <= last.end) last.end = Math.max(last.end, end);
    else this.segments.push({ kind, start, end });

    this.trim();
  }

  mark(kind: MarkKind, at: number): void {
    this.marks.push({ kind, at });

    if (this.marks.length > 160) this.marks.splice(0, this.marks.length - 160);
  }

  private trim(): void {
    if (this.segments.length > 240) this.segments.splice(0, this.segments.length - 240);
  }
}

interface Palette {
  waiting: string;
  fetching: string;
  backoff: string;
  success: string;
  cooldown: string;
  idle: string;
  accent: string;
  label: string;
  dim: string;
  grid: string;
  panel: string;
  font: string;
}

const LANE_HEIGHT = 22;
const LANE_GAP = 6;
const GROUP_GAP = 14;
const AXIS_HEIGHT = 22;
const TOP = 4;

export class TimelineView {
  private palette: Palette | undefined;

  private width = 0;

  private dpr = 1;

  private readonly ctx: CanvasRenderingContext2D;

  private hatch: CanvasPattern | null = null;

  private pausedHatch: CanvasPattern | null = null;

  readonly restarts: number[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly lanes: Lane[],
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  get height(): number {
    const providers = this.lanes.filter((lane) => lane.group === 'provider').length;

    return (
      TOP +
      this.lanes.length * (LANE_HEIGHT + LANE_GAP) +
      (providers > 0 ? GROUP_GAP : 0) +
      AXIS_HEIGHT
    );
  }

  /** Past and future visible around "now", in ms. Narrow screens show less. */
  get window(): { past: number; future: number } {
    return this.width < 520 ? { past: 14_000, future: 6_000 } : { past: 24_000, future: 6_000 };
  }

  resize(width: number): void {
    this.width = width;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.height = `${this.height}px`;
  }

  /** Read the theme. Call again when `data-theme` changes. */
  readTheme(element: Element): void {
    const style = getComputedStyle(element);
    const css = (name: string) => style.getPropertyValue(name).trim();

    this.palette = {
      waiting: css('--qk-phase-waiting'),
      fetching: css('--qk-phase-fetching'),
      backoff: css('--qk-phase-backoff'),
      success: css('--qk-phase-success'),
      cooldown: css('--qk-phase-cooldown'),
      idle: css('--qk-phase-idle'),
      accent: css('--sl-color-accent'),
      label: css('--sl-color-gray-2'),
      dim: css('--sl-color-gray-4'),
      grid: css('--qk-grid'),
      panel: css('--qk-panel'),
      font: css('--sl-font-mono') || 'monospace',
    };
    this.hatch = this.stripes(this.palette.cooldown, 0.6);
    this.pausedHatch = this.stripes(this.palette.idle, 0.9);
  }

  private stripes(color: string, alpha: number): CanvasPattern | null {
    const size = Math.round(8 * this.dpr) || 8;
    const tile = document.createElement('canvas');

    tile.width = size;
    tile.height = size;
    const ctx = tile.getContext('2d')!;

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2 * this.dpr;
    ctx.beginPath();

    for (const offset of [-size, 0, size]) {
      ctx.moveTo(offset, size);
      ctx.lineTo(offset + size, 0);
    }

    ctx.stroke();

    return this.ctx.createPattern(tile, 'repeat');
  }

  draw(now: number): void {
    const p = this.palette;

    if (!p || this.width === 0) return;

    const { ctx, dpr, width } = this;
    const narrow = width < 520;
    const labelWidth = narrow ? 78 : 112;
    const left = labelWidth;
    const right = width - 8;
    const { past, future } = this.window;
    const from = now - past;
    const to = now + future;
    const scale = (right - left) / (to - from);
    const x = (t: number) => left + (t - from) * scale;
    const nowX = x(now);
    const lanesBottom = this.height - AXIS_HEIGHT;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, this.height);

    // Future: faint wash, so cooldown and not-before read as "ahead of now".
    ctx.fillStyle = p.grid;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(nowX, 0, right - nowX, lanesBottom);
    ctx.globalAlpha = 1;

    // One grid line per second, moving with time.
    ctx.fillStyle = p.grid;

    for (let s = Math.ceil(from / 1000) * 1000; s <= to; s += 1000) {
      ctx.fillRect(Math.round(x(s)), 0, 1, lanesBottom);
    }

    // Shift the hatch with time so stripes travel with their segment.
    const shift = new DOMMatrix().translateSelf(((x(0) % 8) + 8) % 8, 0).scaleSelf(1 / dpr);

    this.hatch?.setTransform(shift);
    this.pausedHatch?.setTransform(shift);

    ctx.font = `500 11px ${p.font}`;
    ctx.textBaseline = 'middle';

    let y = TOP;
    let previous: Lane['group'] | undefined;

    for (const lane of this.lanes) {
      if (previous === 'query' && lane.group === 'provider') {
        ctx.fillStyle = p.dim;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(8, y + GROUP_GAP / 2 - 1, width - 16, 1);
        ctx.globalAlpha = 1;
        y += GROUP_GAP;
      }

      previous = lane.group;
      this.drawLane(lane, y, { x, from, to, left, right, labelWidth, now, narrow });
      y += LANE_HEIGHT + LANE_GAP;
    }

    // Client restarts.
    ctx.strokeStyle = p.dim;
    ctx.setLineDash([3, 3]);

    for (const at of this.restarts) {
      if (at < from || at > to) continue;

      ctx.beginPath();
      ctx.moveTo(Math.round(x(at)) + 0.5, 0);
      ctx.lineTo(Math.round(x(at)) + 0.5, lanesBottom);
      ctx.stroke();
    }

    ctx.setLineDash([]);

    // Now line.
    ctx.fillStyle = p.accent;
    ctx.fillRect(Math.round(nowX) - 1, 0, 2, lanesBottom + 4);

    // Axis.
    ctx.font = `10px ${p.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const axisY = this.height - 6;

    const restartLabels = this.restarts
      .filter((at) => at >= from + 2000 && at <= now - 2500)
      .map((at) => x(at));

    for (let s = -Math.floor(past / 5000) * 5; s <= future / 1000; s += 5) {
      if (s === 0) continue;

      const tx = x(now + s * 1000);

      if (tx < left + 10 || tx > right - 10) continue;

      if (restartLabels.some((rx) => tx > rx - 16 && tx < rx + 76)) continue;

      ctx.fillStyle = p.dim;
      ctx.fillText(`${s > 0 ? '+' : ''}${s}s`, tx, axisY);
    }

    ctx.fillStyle = p.accent;
    ctx.fillText('now', nowX, axisY);

    ctx.textAlign = 'left';
    ctx.fillStyle = p.dim;

    for (const rx of restartLabels) ctx.fillText('new client', rx + 4, axisY);
  }

  private drawLane(
    lane: Lane,
    y: number,
    view: {
      x: (t: number) => number;
      from: number;
      to: number;
      left: number;
      right: number;
      labelWidth: number;
      now: number;
      narrow: boolean;
    },
  ): void {
    const p = this.palette!;
    const { ctx } = this;
    const { x, from, to, left, right, now } = view;
    const mid = y + LANE_HEIGHT / 2;

    // Label, and meta such as "2/2".
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = `500 ${view.narrow ? 10 : 11}px ${p.font}`;
    ctx.fillStyle = lane.group === 'provider' ? p.cooldown : p.label;
    // Narrow screens drop the permit count; the label alone fills the column.
    const meta = view.narrow ? '' : lane.meta;
    const metaWidth = meta ? ctx.measureText(` ${meta}`).width : 0;

    ctx.fillText(lane.label, view.labelWidth - 10 - metaWidth, mid);

    if (meta) {
      ctx.fillStyle = p.dim;
      ctx.fillText(` ${meta}`, view.labelWidth - 10, mid);
    }

    // Track baseline.
    ctx.fillStyle = p.grid;
    ctx.fillRect(left, mid, right - left, 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, y - 2, right - left, LANE_HEIGHT + 4);
    ctx.clip();

    for (const segment of lane.segments) {
      const end = segment.end ?? now;

      if (end < from || segment.start > to) continue;

      const x0 = x(segment.start);
      const w = Math.max(2, x(end) - x0);

      switch (segment.kind) {
        case 'waiting':
        case 'fetching':
        case 'backoff':
          ctx.fillStyle = p[segment.kind];
          this.bar(x0, y + 4, w, LANE_HEIGHT - 8);
          break;
        case 'paused':
          ctx.fillStyle = this.pausedHatch ?? p.idle;
          this.bar(x0, y + 6, w, LANE_HEIGHT - 12);
          break;
        case 'cooldown':
          ctx.fillStyle = this.hatch ?? p.cooldown;
          this.bar(x0, y + 2, w, LANE_HEIGHT - 4);
          ctx.strokeStyle = p.cooldown;
          ctx.globalAlpha = 0.8;
          ctx.lineWidth = 1;
          ctx.strokeRect(x0 + 0.5, y + 2.5, w - 1, LANE_HEIGHT - 5);
          ctx.globalAlpha = 1;
          break;
        case 'spacing':
          ctx.fillStyle = p.waiting;
          ctx.globalAlpha = 0.55;
          this.bar(x0, mid - 2, w, 4);
          ctx.globalAlpha = 1;
          break;
      }
    }

    for (const mark of lane.marks) {
      if (mark.at < from || mark.at > to) continue;

      const mx = Math.round(x(mark.at));

      switch (mark.kind) {
        case 'success':
          ctx.fillStyle = p.success;
          ctx.fillRect(mx - 1, y, 3, LANE_HEIGHT);
          break;
        case 'failure':
        case 'ratelimit':
          ctx.strokeStyle = p.backoff;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx - 4, y + 1);
          ctx.lineTo(mx + 4, y + 9);
          ctx.moveTo(mx + 4, y + 1);
          ctx.lineTo(mx - 4, y + 9);
          ctx.stroke();

          if (mark.kind === 'ratelimit') {
            ctx.font = `700 10px ${p.font}`;
            ctx.textAlign = 'left';
            const tw = ctx.measureText('429').width;

            ctx.fillStyle = p.panel;
            ctx.fillRect(mx + 5, y, tw + 4, 11);
            ctx.fillStyle = p.backoff;
            ctx.fillText('429', mx + 7, y + 6);
          }

          break;
        case 'skip':
          ctx.fillStyle = p.dim;
          ctx.beginPath();
          ctx.arc(mx, y + LANE_HEIGHT - 3, 2.5, 0, Math.PI * 2);
          ctx.fill();
          break;
      }
    }

    ctx.restore();
  }

  private bar(x: number, y: number, w: number, h: number): void {
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, 2);
    this.ctx.fill();
  }
}
