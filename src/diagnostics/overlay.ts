/** In-game diagnostics overlay: FPS, frame-time graph, body count, last error, copy-report button. Updated at 4 Hz. */
export interface DiagSource {
  frameTimes: Float32Array; // ring buffer of frame intervals (ms)
  workTimes: Float32Array; // ring buffer of update+render CPU time (ms)
  head: number;
  count: number;
  stats(): Record<string, string | number>;
}

export const errors: { last: string; count: number } = { last: '', count: 0 };

export function installErrorCapture(): void {
  window.addEventListener('error', (e) => {
    errors.count++;
    errors.last = `${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`;
  });
  window.addEventListener('unhandledrejection', (e) => {
    errors.count++;
    const r = e.reason as { message?: string } | undefined;
    errors.last = 'unhandled rejection: ' + (r && r.message ? r.message : String(e.reason));
  });
}

export function percentile(arr: ArrayLike<number>, n: number, p: number): number {
  const a: number[] = [];
  for (let i = 0; i < n; i++) a.push(arr[i]!);
  if (a.length === 0) return 0;
  a.sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))]!;
}

export class DiagOverlay {
  readonly root: HTMLElement;
  private text: HTMLElement;
  private graph: HTMLCanvasElement;
  private gctx: CanvasRenderingContext2D | null;
  private timer = 0;
  visible = false;

  constructor(parent: HTMLElement, private src: DiagSource) {
    this.root = document.createElement('div');
    this.root.className = 'diag hidden';
    this.graph = document.createElement('canvas');
    this.graph.width = 180;
    this.graph.height = 46;
    this.gctx = this.graph.getContext('2d');
    this.text = document.createElement('pre');
    const copy = document.createElement('button');
    copy.className = 'pbtn small';
    copy.textContent = 'Copy report';
    copy.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.copy(copy);
    });
    this.root.append(this.graph, this.text, copy);
    parent.appendChild(this.root);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.root.classList.toggle('hidden', !v);
  }

  report(): string {
    const s = this.src;
    const n = Math.min(s.count, s.frameTimes.length);
    const lines = [
      `The Mushroomer diagnostics — ${new Date().toISOString()}`,
      `UA: ${navigator.userAgent}`,
      `screen: ${innerWidth}x${innerHeight} dpr ${devicePixelRatio}`,
      `frame ms p50 ${percentile(s.frameTimes, n, 50).toFixed(1)} p95 ${percentile(s.frameTimes, n, 95).toFixed(1)} p99 ${percentile(s.frameTimes, n, 99).toFixed(1)}`,
      `work ms p50 ${percentile(s.workTimes, n, 50).toFixed(1)} p95 ${percentile(s.workTimes, n, 95).toFixed(1)}`,
    ];
    for (const [k, v] of Object.entries(s.stats())) lines.push(`${k}: ${v}`);
    lines.push(`errors: ${errors.count}`, `last error: ${errors.last || '-'}`);
    return lines.join('\n');
  }

  private async copy(btn: HTMLButtonElement): Promise<void> {
    const r = this.report();
    let ok = false;
    try {
      await navigator.clipboard.writeText(r);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = r;
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    btn.textContent = ok ? 'Copied!' : 'Copy failed';
    setTimeout(() => (btn.textContent = 'Copy report'), 1500);
  }

  /** Call every frame; only touches the DOM 4 times per second. */
  tick(dt: number): void {
    if (!this.visible) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.25;
    const s = this.src;
    const n = Math.min(s.count, s.frameTimes.length);
    const recent = Math.min(n, 60);
    let sum = 0;
    for (let i = 0; i < recent; i++) sum += s.frameTimes[(s.head - 1 - i + s.frameTimes.length) % s.frameTimes.length]!;
    const fps = recent > 0 ? 1000 / (sum / recent) : 0;
    const st = s.stats();
    this.text.textContent =
      `FPS ${fps.toFixed(0)}  p95 ${percentile(s.frameTimes, n, 95).toFixed(1)}ms\n` +
      Object.entries(st).map(([k, v]) => `${k}: ${v}`).join('\n') +
      `\nerr: ${errors.last ? errors.last.slice(0, 80) : '-'}`;
    const g = this.gctx;
    if (!g) return;
    g.clearRect(0, 0, 180, 46);
    g.fillStyle = 'rgba(0,0,0,0.4)';
    g.fillRect(0, 0, 180, 46);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    for (const ms of [16.7, 33.3]) {
      const y = 46 - (ms / 50) * 46;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(180, y);
      g.stroke();
    }
    const L = s.frameTimes.length;
    for (let i = 0; i < 180 && i < n; i++) {
      const v = s.frameTimes[(s.head - 1 - i + L) % L]!;
      g.fillStyle = v > 33 ? '#ff5a4a' : v > 20 ? '#ffd166' : '#7ee081';
      const h = Math.min(46, (v / 50) * 46);
      g.fillRect(179 - i, 46 - h, 1, h);
    }
  }
}
