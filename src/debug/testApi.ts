/** window.__sheep: hooks used by the Playwright tests (and handy for debugging). */
import { scatterThing } from '../entities/sections';
import type { App } from '../main';
import type { CreatureType, DeathKind } from '../entities/types';
import { EFFECT_NAMES, type EffectId } from '../data/effects';
import { addEffect } from '../effects/tick';
import { MATERIALS } from '../data/materials';
import { errors } from '../diagnostics/overlay';
import { ChaosBot } from './chaosBot';
import { DT } from '../core/config';

export function installTestApi(app: App): void {
  const api = {
    app,
    get game() {
      return app.game;
    },
    errors,
    step(n: number) {
      for (let i = 0; i < n; i++) app.game.step();
    },
    setManual(m: boolean) {
      app.manual = m;
      app.loop.reset();
    },
    reset(seed: number) {
      app.newGame(seed);
    },
    stats() {
      const g = app.game;
      return {
        bodies: g.dynamicCount,
        rapierBodies: g.rapierDynamicBodies(),
        objs: g.objs.length,
        creatures: g.creatures.list.length + g.creatures.dozers.length,
        particles: g.particles.n,
        breaks: g.stats.breaks,
        explosions: g.stats.explosions,
        deaths: g.stats.deaths,
        player: { x: g.player.x, y: g.player.y, grounded: g.player.grounded, jumps: g.player.jumps, burning: g.player.burning },
        time: g.time,
        tool: g.tool,
        potion: g.potion,
        zones: g.zones.length,
        projectiles: g.projs.length,
        grab: !!g.grab,
        paused: app.paused,
        quality: app.quality.level,
        finite: g.checkFinite(),
        sites: g.terrain.sites.map((s) => ({ kind: s.kind, cx: s.cx, y: s.y, raised: s.raised })),
        sounds: g.sounds.total,
        audioPlayed: (app.audio as unknown as { played: number }).played,
      };
    },
    effectName(e: EffectId) {
      return EFFECT_NAMES[e];
    },
    /** world -> CSS pixel coordinates (for synthetic pointer events) */
    toScreen(x: number, y: number) {
      const c = app.renderer.cam;
      return { x: c.toScreenX(x), y: c.toScreenY(y) };
    },
    /** close-up camera for screenshots (1 = normal) */
    zoom(k: number) {
      app.renderer.cam.zoom = k;
      app.resize();
      app.renderer.cam.follow(app.game.player.x, app.game.player.y, app.game.player.facing, 0, true);
    },
    /** show the game without the start overlay */
    begin() {
      app.started = true;
      app.hud.hideStart();
    },
    camera() {
      const c = app.renderer.cam;
      return { x: c.x, y: c.y, ppm: c.ppm, w: c.w, h: c.h };
    },
    /** one of the street's scattered things (a spec to give to createObj) */
    scatterThing(kind: string, x: number, gy: number) {
      return scatterThing(kind, x, gy);
    },
    teleportPlayer(x: number) {
      const g = app.game;
      const y = g.terrain.groundAt(x) + 1.2;
      g.player.body.setTranslation({ x, y }, true);
      g.player.body.setLinvel({ x: 0, y: 0 }, true);
      g.player.x = x;
      g.player.y = y;
      app.renderer.cam.follow(x, y, g.player.facing, 0, true);
    },
    spawnCreature(type: CreatureType, x: number) {
      const c = app.game.creatures.spawn(type, x, 0);
      return c ? c.id : -1;
    },
    creature(id: number) {
      const c = app.game.creatures.list.find((k) => k.id === id);
      if (!c) return null;
      return { id: c.id, type: c.type, x: c.x, y: c.y, hp: c.hp, state: c.state, dead: c.dead, deathKind: c.deathKind, alive: c.alive, fx: Array.from(c.fx.v) };
    },
    killCreature(id: number, kind: DeathKind) {
      const c = app.game.creatures.list.find((k) => k.id === id);
      if (c) app.game.creatures.forceKill(c, kind);
    },
    clearCreatures() {
      const g = app.game;
      for (const c of g.creatures.list.slice()) g.creatures.remove(c);
      g.creatures.list = [];
      g.creatures.spawnT = 1e9;
    },
    applyEffectNear(x: number, y: number, r: number, eff: EffectId, amount: number) {
      const g = app.game;
      let n = 0;
      for (const o of g.objs) {
        if (o.alive && Math.hypot(o.x - x, o.y - y) < r) {
          addEffect(o.fx, o.mat, eff, amount);
          o.body.wakeUp();
          n++;
        }
      }
      for (const c of g.creatures.list) {
        if (c.alive && Math.hypot(c.x - x, c.y - y) < r) {
          addEffect(c.fx, MATERIALS.flesh, eff, amount);
          n++;
        }
      }
      return n;
    },
    objectsNear(x: number, r: number) {
      return app.game.objs.filter((o) => o.alive && Math.abs(o.x - x) < r).map((o) => ({ id: o.id, mat: o.mat.id, tag: o.tag, x: o.x, y: o.y, fx: Array.from(o.fx.v), charred: o.fx.charred, scale: o.fx.scale }));
    },
    explode(x: number, y: number, power = 1) {
      app.game.explode(x, y, power, 4.2);
    },
    percentiles() {
      return app.percentiles();
    },
    /** go in / come out of the building at the wizard's position */
    useDoor() {
      return app.game.useDoor();
    },
    unlockAll() {
      app.game.inv.unlockAll();
    },
    startBot(seed: number, intensity = 1, heavy = false) {
      app.game.inv.unlockAll(); // the bot uses every tool
      const bot = new ChaosBot(seed, intensity, heavy);
      app.onStep = () => bot.update(app.game, DT);
      return true;
    },
    stopBot() {
      app.onStep = null;
    },
    startRecording() {
      app.recording = { frame: [], work: [], quality: [], step: [], render: [], steps: [] };
    },
    stopRecording() {
      const r = app.recording;
      app.recording = null;
      return r;
    },
    heap() {
      const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return m ? m.usedJSHeapSize : -1;
    },
  };
  (window as unknown as { __sheep: typeof api }).__sheep = api;
}
