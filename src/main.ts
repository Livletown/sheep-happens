/** App bootstrap: loop, resize/rotation, visibility pause, fullscreen, wiring. */
import { Game, initPhysics } from './game';
import { FixedLoop } from './core/loop';
import { MAX_SUBSTEPS } from './core/config';
import { Quality } from './diagnostics/quality';
import { Renderer } from './render/renderer';
import { Input } from './input/pointers';
import { Audio } from './audio/synth';
import { Hud } from './ui/hud';
import { DiagOverlay, installErrorCapture, errors, percentile } from './diagnostics/overlay';
import { installTestApi } from './debug/testApi';
import { toolDef, TOOLS, WEAPONS, POTIONS } from './data/tools';
import type { MenuInfo } from './ui/hud';
import { HOW, WILD_HINTS } from './data/discover';
import { itemName, strainPotion, type Item } from './data/items';
import { STRAINS } from './data/fungi';
import { SECTIONS } from './data/sections';

function itemIcon(it: Item): string {
  if (it.kind === 'tool') return TOOLS.find((t) => t.id === it.id)?.icon ?? '?';
  if (it.kind === 'weapon') return WEAPONS[it.i]?.icon ?? '?';
  if (it.kind === 'key') return '🔑';
  if (it.kind === 'ammo') return '📦';
  return POTIONS[it.i] ? (POTIONS[it.i]!.fungal ? '🍄' : '🧪') : '?';
}
import { roomAt, roomX0, ROOM_W, ROOM_H } from './core/world';
import { VIEW_H, ARENA_W } from './core/config';

installErrorCapture();

/** Everything the menu shows (built only when it opens). */
import { CHAPTERS } from './entities/story';
import { SECRETS } from './entities/fun';

function menuInfo(g: Game): MenuInfo {
  const items: MenuInfo['items'] = [];
  for (const h of HOW) items.push({ name: itemName(h.item), icon: itemIcon(h.item), found: g.inv.has(h.item), hint: h.hint });
  for (const st of STRAINS) {
    const p = strainPotion(st.id);
    items.push({ name: st.name + ' potion', icon: '🍄', found: g.inv.potions.has(p), hint: WILD_HINTS[st.id] ?? '' });
  }
  const mins = Math.floor(g.time / 60);
  return {
    sections: SECTIONS.map((s, i) => ({ name: s.name, x0: s.x0, x1: s.x1, visited: g.sections.generated.has(i) })),
    worldW: SECTIONS[SECTIONS.length - 1]!.x1,
    playerX: Math.min(SECTIONS[SECTIONS.length - 1]!.x1, g.player.x),
    money: g.things.money,
    stars: g.wanted.stars,
    bribeCost: g.jobs.bribeCost,
    items,
    journal: CHAPTERS.map((c) => ({ title: c.title, text: c.text, unlocked: g.story.isUnlocked(c.id), hint: c.hint || '...' })),
    secrets: SECRETS.map((x) => ({ name: x.name, found: g.fun.secrets.has(x.id), hint: x.hint })),
    stats: [
      ['Money', '$ ' + g.things.money],
      ['Secrets found', g.fun.secrets.size + ' / ' + SECRETS.length],
      ['Lightning strikes', String(g.weather.strikes)],
      ['Odd jobs done', String(g.jobs.done)],
      ['Rampages won', String(g.jobs.rampages)],
      ['Things broken', String(g.stats.breaks)],
      ['Explosions', String(g.stats.explosions)],
      ['Creatures killed', String(g.stats.deaths)],
      ['Times you died', String(g.player.deaths)],
      ['Cars driven', String(g.vehicle.drives)],
      ['Time in this world', mins + ' min'],
    ],
  };
}

const params = new URLSearchParams(location.search);
const manual = params.has('manual');
/** ?all=1: everything unlocked from the start (tests, or just to play); otherwise you explore */
const unlockAll = params.has('all');

export class App {
  game!: Game;
  private dlgVersion = -1;
  readonly quality = new Quality();
  readonly loop = new FixedLoop();
  readonly renderer: Renderer;
  readonly input: Input;
  readonly audio = new Audio();
  readonly hud: Hud;
  readonly diag: DiagOverlay;
  readonly frameTimes = new Float32Array(600);
  readonly workTimes = new Float32Array(600);
  ftHead = 0;
  ftCount = 0;
  paused = false;
  hidden = false;
  portrait = false;
  manual = manual;
  started = false;
  last = 0;
  frames = 0;
  resScale = 1;
  private snapCam = true;
  private invVersion = -1;
  private camRoom = -1;
  /** test hook run before every fixed step (chaos bot) */
  onStep: (() => void) | null = null;
  /** frame-time recording for the performance test */
  recording: { frame: number[]; work: number[]; quality: number[]; step: number[]; render: number[]; steps: number[] } | null = null;
  lastStepMs = 0;
  lastRenderMs = 0;
  lastSteps = 0;

  constructor(readonly canvas: HTMLCanvasElement, readonly uiRoot: HTMLElement, seed: number) {
    this.renderer = new Renderer(canvas);
    this.newGame(seed);
    this.input = new Input(canvas, this.renderer.cam, () => this.game, () => this.firstGesture());
    const tool0 = this.game.tool;
    this.hud = new Hud(uiRoot, {
      tool: (t) => this.game.setTool(t),
      potion: (p) => (this.game.potion = p),
      weapon: (w) => (this.game.weapons.weapon = w),
      pause: (open) => {
        this.paused = open;
        if (open) this.input.releaseAll();
        this.last = performance.now();
        this.loop.reset();
      },
      reset: () => this.newGame((Math.random() * 2 ** 31) >>> 0),
      mute: (m) => this.audio.setMuted(m),
      music: (on) => this.audio.setMusic(on),
      diagnostics: (on) => this.diag.setVisible(on),
      chaos: (on) => (this.input.ui.chaosVisible = on),
      bribe: () => this.game.jobs.bribe(),
      dialogNext: () => this.game.dialog.next(),
      cycleTrap: () => this.game.traps.cycle(),
      info: () => menuInfo(this.game),
    });
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const app = this;
    this.diag = new DiagOverlay(uiRoot, {
      frameTimes: this.frameTimes,
      workTimes: this.workTimes,
      get head() {
        return app.ftHead;
      },
      get count() {
        return app.ftCount;
      },
      stats: () => this.stats(),
    });
    // the HUD selects a tool when it is built: keep the game's own starting tool
    this.game.setTool(tool0);
    this.hud.sync(this.game.inv, this.game.tool);
    this.invVersion = this.game.inv.version;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120));
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.visibility());
    window.addEventListener('pagehide', () => this.audio.suspend());
    this.blockBrowserGestures();
    for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, () => this.unlock(), { capture: true, passive: true });
    requestAnimationFrame((t) => this.frame(t));
  }

  newGame(seed: number): void {
    const keepTool = this.game ? { tool: this.game.tool, potion: this.game.potion, weapon: this.game.weapons.weapon } : null;
    if (this.game) this.game.destroy();
    this.game = new Game({ seed, quality: this.quality, explore: !unlockAll, weather: true, doze: true, spawnX: ARENA_W / 2 });
    if (keepTool && this.game.inv.toolAvailable(keepTool.tool)) {
      this.game.tool = keepTool.tool;
      if (this.game.inv.potions.has(keepTool.potion)) this.game.potion = keepTool.potion;
      if (this.game.inv.weapons.has(keepTool.weapon)) this.game.weapons.weapon = keepTool.weapon;
    }
    this.hud?.sync(this.game.inv, this.game.tool);
    this.invVersion = this.game.inv.version;
    this.game.particles.setBudget(this.quality.q.particles);
    this.snapCam = true;
  }

  stats(): Record<string, string | number> {
    const g = this.game;
    return {
      seed: g.seed,
      bodies: `${g.dynamicCount} / ${this.quality.q.bodyCap}`,
      objects: g.objs.length,
      creatures: g.creatures.list.length,
      particles: `${g.particles.n} / ${g.particles.budget}`,
      quality: `L${this.quality.level} res ${this.quality.q.resScale} frag ${this.quality.q.maxFragments}`,
      'frame ema': this.quality.ema.toFixed(1) + 'ms',
      'time dropped': this.loop.dropped.toFixed(2) + 's',
      chaos: g.chaos.score,
      audio: this.audio.failed ? 'unavailable' : this.audio.muted ? 'muted' : 'on',
      pointers: this.input.activePointers,
    };
  }

  private blockBrowserGestures(): void {
    const stop = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest?.('.diag pre, .card.menu')) return;
      e.preventDefault();
    };
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) {
      document.addEventListener(ev, stop, { passive: false });
    }
    document.addEventListener('wheel', (e) => {
      if (e.ctrlKey) e.preventDefault();
    }, { passive: false });
  }

  private firstGesture(): void {
    if (!this.started) {
      this.started = true;
      this.hud.hideStart();
    }
    this.unlock();
  }

  /**
   * Audio unlock + fullscreen. On touch screens only pointerup/touchend/click count as a user
   * activation (pointerdown does not), so this also runs on those events until it succeeds.
   */
  private fsAttempts = 0;
  unlock(): void {
    this.audio.start();
    if (!this.started || this.manual || document.fullscreenElement || this.fsAttempts >= 4) return;
    this.fsAttempts++;
    const de = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (de.requestFullscreen) {
        de.requestFullscreen({ navigationUI: 'hide' }).then(() => this.lockLandscape()).catch(() => {});
      } else de.webkitRequestFullscreen?.();
    } catch {
      /* not supported */
    }
    this.lockLandscape();
  }

  private lockLandscape(): void {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    try {
      o?.lock?.('landscape').catch(() => {});
    } catch {
      /* not supported */
    }
  }

  resize(): void {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.resScale = this.quality.q.resScale;
    this.renderer.resize(w, h, window.devicePixelRatio || 1, this.resScale);
    this.input.resize(w, h);
    this.portrait = h > w * 1.05;
    document.body.classList.toggle('portrait', this.portrait);
    if (this.portrait) this.input.releaseAll();
  }

  private visibility(): void {
    this.hidden = document.visibilityState === 'hidden';
    if (this.hidden) {
      this.input.releaseAll();
      this.audio.suspend();
    } else {
      this.audio.resume();
      this.last = performance.now();
      this.loop.reset(); // never simulate the time spent hidden
    }
  }

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    if (this.hidden) {
      this.last = now;
      return;
    }
    const dtMs = this.last ? now - this.last : 16.7;
    this.last = now;
    const t0 = performance.now();
    try {
      this.tick(dtMs);
    } catch (e) {
      errors.count++;
      errors.last = 'frame: ' + (e instanceof Error ? e.message + ' ' + (e.stack ?? '').split('\n')[1] : String(e));
      console.error(e);
    }
    const work = performance.now() - t0;
    this.frameTimes[this.ftHead] = dtMs;
    this.workTimes[this.ftHead] = work;
    if (this.recording) {
      this.recording.frame.push(dtMs);
      this.recording.work.push(work);
      this.recording.quality.push(this.quality.level);
      this.recording.step.push(this.lastStepMs);
      this.recording.render.push(this.lastRenderMs);
      this.recording.steps.push(this.lastSteps);
    }
    this.ftHead = (this.ftHead + 1) % this.frameTimes.length;
    this.ftCount++;
  }

  private tick(dtMs: number): void {
    const g = this.game;
    const dt = Math.min(dtMs, 100) / 1000;
    const running = !this.paused && !this.portrait;
    if (running && !this.manual && this.frames > 30) {
      if (this.quality.update(dtMs)) {
        g.particles.setBudget(this.quality.q.particles);
        if (this.quality.q.resScale !== this.resScale) this.resize();
      }
    }
    this.frames++;
    this.input.update();
    if (running && !this.manual) {
      // under heavy load, cap substeps harder: brief slow motion instead of a frame-time spiral
      const ema = this.quality.ema;
      this.loop.maxSteps = ema > 30 ? 2 : ema > 21 ? 3 : MAX_SUBSTEPS;
      let steps = this.loop.advance(dt);
      if (g.hitStop > 0) {
        g.hitStop -= dt;
        steps = 0;
      }
      const ts = performance.now();
      this.lastSteps = steps;
      for (let i = 0; i < steps; i++) {
        this.onStep?.();
        g.step();
      }
      this.lastStepMs = performance.now() - ts;
    }
    const cam = this.renderer.cam;
    // something found: refresh the HUD (only then: no per-frame DOM work) and pick it up
    if (g.inv.version !== this.invVersion) {
      this.invVersion = g.inv.version;
      this.hud.sync(g.inv, g.tool);
      const found = g.pickups.found;
      g.pickups.found = null;
      if (found) g.dialog.say('🎒 Found', itemName(found) + ' (now in your bag)');
    }
    // the message box: DOM work only when the shown message changes
    if (g.dialog.version !== this.dlgVersion) {
      this.dlgVersion = g.dialog.version;
      const m = g.dialog.current;
      this.hud.showDialog(m ? m.who : '', m ? m.text : '', Math.max(0, g.dialog.queue.length - 1));
    }
    // inside a building the camera frames the room (closer); outside it follows the wizard
    const room = roomAt(g.player.x);
    if (room !== this.camRoom) {
      this.camRoom = room;
      if (room >= 0) {
        const x0 = roomX0(room);
        cam.room = { x0, x1: x0 + ROOM_W, floor: g.rooms.floorY(room) };
        cam.zoom = VIEW_H / (ROOM_H + 2.3);
      } else {
        cam.room = null;
        cam.zoom = 1;
      }
      this.resize();
      this.snapCam = true;
    }
    // Tools used by tapping where you want to hit (hammer, weapons) keep the wizard centred: with the
    // usual look-ahead he sat at the edge of the left-third joystick zone, so taps on things to his
    // left moved him instead of swinging (you could only hit to the right).
    const mode = toolDef(g.tool).mode;
    const look = mode === 'tap' || mode === 'shoot' ? 0 : g.player.facing;
    cam.follow(g.player.x, g.player.y, look, dt, this.snapCam);
    this.snapCam = false;
    const tr = performance.now();
    this.renderer.render(g, running ? dt : 0, this.input.ui);
    this.lastRenderMs = performance.now() - tr;
    this.audio.flush(g.sounds, cam.x, cam.halfW);
    this.audio.ambience(running ? g.amb.fire : 0, running ? g.amb.acid : 0, dt);
    if (running) this.audio.music(g.prison.inside ? 2 : g.fun.discoT > 0 ? 3 : g.wanted.stars > 0 ? 1 : 0);
    this.diag.tick(dt);
  }

  /** frame-time percentiles over the ring buffer */
  percentiles(): { p50: number; p95: number; p99: number; n: number; work95: number } {
    const n = Math.min(this.ftCount, this.frameTimes.length);
    return {
      p50: percentile(this.frameTimes, n, 50),
      p95: percentile(this.frameTimes, n, 95),
      p99: percentile(this.frameTimes, n, 99),
      work95: percentile(this.workTimes, n, 95),
      n,
    };
  }
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  const ui = document.getElementById('ui');
  if (!canvas || !ui) throw new Error('missing #game/#ui');
  await initPhysics();
  const seedParam = Number(params.get('seed'));
  const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam >>> 0 : (Math.random() * 2 ** 31) >>> 0;
  const app = new App(canvas, ui, seed);
  installTestApi(app);
  document.body.classList.add('ready');
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !manual) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

boot().catch((e) => {
  errors.count++;
  errors.last = 'boot: ' + (e instanceof Error ? e.message : String(e));
  const d = document.createElement('div');
  d.className = 'fatal';
  d.textContent = 'Could not start: ' + errors.last;
  document.body.appendChild(d);
  console.error(e);
});
