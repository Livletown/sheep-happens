/**
 * Performance measurement: Chromium with CDP CPU throttling x4 (rough mid-range phone
 * approximation), heavy scripted chaos for 60 s of real time, frame-time p50/p95/p99.
 * Results are written to test-results/perf.json and summarised in REPORT.md.
 */
import { test, expect, chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

const DURATION = Number(process.env.PERF_SECONDS ?? 60);
const THROTTLE = Number(process.env.PERF_THROTTLE ?? 4);
const pct = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0;
};

const DPRS = (process.env.PERF_DPRS ?? '1,2').split(',').map(Number);
const MODES = (process.env.PERF_MODES ?? 'gpu,swiftshader').split(',');
const SCENARIO = process.env.PERF_SCENARIO ?? 'heavy'; // heavy: bot x2.5 + crate/TNT waves; typical: bot x1
const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
for (const mode of MODES)
for (const dsf of DPRS) {
  test(`${SCENARIO} chaos, CPU throttling x${THROTTLE}, devicePixelRatio ${dsf}, ${mode} raster`, async ({ baseURL }) => {
    const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', ...(mode === 'gpu' ? GPU_ARGS : [])] });
    const ctx = await browser.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: dsf, hasTouch: true });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const cdp = await ctx.newCDPSession(page);
    await page.goto(baseURL + '/index.html?seed=4242&all=1');
    await page.waitForFunction(() => document.body.classList.contains('ready'));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
    await page.evaluate(() => {
      const el = document.getElementById('game')!;
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, pointerType: 'touch', clientX: 600, clientY: 200, bubbles: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, pointerType: 'touch', clientX: 600, clientY: 200, bubbles: true }));
    });
    await page.waitForTimeout(2000); // warm-up
    const heap0 = await page.evaluate(() => (window as any).__sheep.heap());
    await page.evaluate((sc) => {
      const s = (window as any).__sheep;
      if (sc === 'heavy') s.startBot(7, 2.5, true);
      else s.startBot(7, 1, false);
      s.startRecording();
    }, SCENARIO);
    const samples: { t: number; bodies: number; particles: number; creatures: number; quality: number }[] = [];
    for (let t = 0; t < DURATION; t += 5) {
      await page.waitForTimeout(5000);
      const st = await page.evaluate(() => (window as any).__sheep.stats());
      samples.push({ t: t + 5, bodies: st.bodies, particles: st.particles, creatures: st.creatures, quality: st.quality });
    }
    const rec = await page.evaluate(() => (window as any).__sheep.stopRecording());
    const st = await page.evaluate(() => (window as any).__sheep.stats());
    const heap1 = await page.evaluate(() => (window as any).__sheep.heap());
    const frame: number[] = rec.frame.slice(30);
    const work: number[] = rec.work.slice(30);
    const result = {
      scenario: SCENARIO,
      devicePixelRatio: dsf,
      raster: mode,
      renderer: await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return gl && e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)).slice(0, 60) : 'unknown'; }),
      cpuThrottling: THROTTLE,
      seconds: DURATION,
      frames: frame.length,
      avgFps: +(1000 / (frame.reduce((a, b) => a + b, 0) / frame.length)).toFixed(1),
      frameMs: { p50: +pct(frame, 50).toFixed(1), p95: +pct(frame, 95).toFixed(1), p99: +pct(frame, 99).toFixed(1), max: +Math.max(...frame).toFixed(1) },
      workMs: { p50: +pct(work, 50).toFixed(1), p95: +pct(work, 95).toFixed(1), p99: +pct(work, 99).toFixed(1) },
      physicsMsPerFrame: { p50: +pct(rec.step.slice(30), 50).toFixed(1), p95: +pct(rec.step.slice(30), 95).toFixed(1) },
      renderMsPerFrame: { p50: +pct(rec.render.slice(30), 50).toFixed(1), p95: +pct(rec.render.slice(30), 95).toFixed(1) },
      avgStepsPerFrame: +(rec.steps.slice(30).reduce((a: number, b: number) => a + b, 0) / (rec.steps.length - 30)).toFixed(2),
      under30fpsFrames: frame.filter((f) => f > 34).length,
      qualityLevels: { start: rec.quality[0], end: rec.quality[rec.quality.length - 1], max: Math.max(...rec.quality) },
      final: { bodies: st.bodies, explosions: st.explosions, breaks: st.breaks, deaths: st.deaths },
      samples,
      heapMB: { before: +(heap0 / 1e6).toFixed(1), after: +(heap1 / 1e6).toFixed(1) },
      errors,
    };
    console.log(JSON.stringify(result));
    mkdirSync('test-results', { recursive: true });
    const file = 'test-results/perf.json';
    const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    all[`${SCENARIO}-${mode}-dpr${dsf}-x${THROTTLE}`] = result;
    writeFileSync(file, JSON.stringify(all, null, 2));
    await browser.close();
    expect(errors).toEqual([]);
    expect(st.finite).toBeNull();
    expect(st.explosions).toBeGreaterThan(SCENARIO === 'heavy' ? DURATION * 0.6 : DURATION * 0.15); // it really was chaos
  });
}
