/** Canvas 2D renderer: flat vector shapes, thin dark outlines, cached sky and ground layers. */
import { ARENA_W, TOWN_W, GRAVITY, DT, MAX_DPR } from '../core/config';
import { hash01 } from '../core/rng';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC } from '../data/effects';
import { POTIONS, WEAPONS, potionFor } from '../data/tools';
import { TRAP_NAMES } from '../data/items';
import { RES } from '../entities/terrain';
import type { Game } from '../game';
import type { Obj, Projectile, Zone } from '../entities/types';
import { COLORS, color, P_DOT, P_SHARD, P_SMOKE, P_SPARK, P_FLAME, P_BUBBLE, P_CONFETTI, P_FEATHER, P_WOOL, P_ICE, P_RING, P_DROP, P_SPORE, P_ASH, P_INK, P_CASING, P_BUBBLE_FLOAT, P_POWDER, P_BLOOD, P_COIN, P_BEE, P_PULP, P_LEAF } from '../fx/particles';
import { strainDef, MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU } from '../data/fungi';
import { paintGround, DIRT, GRAVEL, drawMiniShroom } from './drawGround';
import { drawWorldExtras } from './drawExtras';
import { predictTrajectory, throwVelocity } from '../tools/trajectory';
import { Camera } from './camera';
import { drawCreature, drawStatueParts } from './drawCreature';
import { drawPlayer } from './drawPlayer';
import { drawBackdrop, litWindows } from './drawBackdrop';
import { Textures, texFor } from './textures';
import { drawMerule } from './drawFungi';
import { drawRoom, drawPickups } from './drawRooms';
import { drawFunny, drawGhost, drawOverlays, FUNNY_TAGS } from './drawThings';
import { drawLook } from './drawLooks';
import { roomAt } from '../core/world';
import { pavedAt } from '../data/sections';
import type { Layout } from '../input/gestures';

export interface UiState {
  layout: Layout;
  joy: { active: boolean; bx: number; by: number; x: number; y: number };
  jumpDown: boolean;
  grabFinger: { active: boolean; x: number; y: number };
  doorPressed: number;
  chaosVisible: boolean;
}

const TILE = 512;
/** particle flame colours from hottest to coolest (registered once) */
const FLAME_RAMP = ['#ffd25a', '#ff9a2a', '#ff5a1f', '#e02a18', '#b81d12'].map((c) => color(c));
/** drawn flames: base (orange-yellow), body (orange-red), tip (red) */
const FLAME_RGBA = ['#ffa630', '#ff5a1f', '#e0261a'];
const SKY_TOP = '#7ec8f0', SKY_BOT = '#d8f1fb';


export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  readonly cam = new Camera();
  k = 1; // backing pixels per CSS px
  private sky: HTMLCanvasElement | null = null;
  private hills: HTMLCanvasElement | null = null;
  private tiles = new Map<number, HTMLCanvasElement>();
  private tileOrder: number[] = [];
  /** tiles whose ground changed since they were painted (rebuilt a few per frame) */
  private stale = new Set<number>();
  private tileTop = 0;
  private tileBot = 0;
  private arc = new Float32Array(80);
  private sv = { x: 0, y: 0 };
  private t = 0;
  frame = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.tex = new Textures(ctx);
  }
  readonly tex: Textures;
  private vignette: HTMLCanvasElement | null = null;

  resize(cssW: number, cssH: number, dpr: number, resScale: number): void {
    this.k = Math.max(0.5, Math.min(dpr, MAX_DPR) * resScale);
    const bw = Math.max(1, Math.round(cssW * this.k)), bh = Math.max(1, Math.round(cssH * this.k));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    this.cam.resize(cssW, cssH);
    this.sky = null;
    this.hills = null;
    this.tiles.clear();
    this.tileOrder.length = 0;
    this.stale.clear();
  }

  // ---------------------------------------------------------------- cached layers

  private makeCanvas(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  private buildSky(): HTMLCanvasElement {
    const c = this.makeCanvas(this.canvas.width, this.canvas.height);
    const x = c.getContext('2d')!;
    const gr = x.createLinearGradient(0, 0, 0, c.height);
    gr.addColorStop(0, SKY_TOP);
    gr.addColorStop(1, SKY_BOT);
    x.fillStyle = gr;
    x.fillRect(0, 0, c.width, c.height);
    // sun
    const s = c.height;
    x.fillStyle = '#fff4c2';
    x.beginPath();
    x.arc(c.width * 0.8, s * 0.18, s * 0.07, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = '#ffe58a';
    x.beginPath();
    x.arc(c.width * 0.8, s * 0.18, s * 0.055, 0, Math.PI * 2);
    x.fill();
    return c;
  }

  /** Far hills + clouds strip for parallax (scrolls at 0.25x). */
  private buildHills(): HTMLCanvasElement {
    const cam = this.cam, k = this.k;
    const wCss = cam.w + ARENA_W * cam.ppm * 0.25 + 40;
    const c = this.makeCanvas(wCss * k, cam.h * k);
    const x = c.getContext('2d')!;
    x.scale(k, k);
    const H = cam.h;
    // clouds
    x.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 14; i++) {
      const cx = hash01(i, 1) * wCss, cy = H * (0.1 + hash01(i, 2) * 0.25), r = H * (0.03 + hash01(i, 3) * 0.03);
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI * 2);
      x.arc(cx + r * 1.1, cy + r * 0.2, r * 0.8, 0, Math.PI * 2);
      x.arc(cx - r * 1.1, cy + r * 0.25, r * 0.7, 0, Math.PI * 2);
      x.fill();
    }
    const layer = (col: string, base: number, amp: number, freq: number, seed: number) => {
      x.fillStyle = col;
      x.beginPath();
      x.moveTo(0, H);
      for (let px = 0; px <= wCss; px += 12) {
        const y = H * base - amp * H * (0.5 + 0.3 * Math.sin(px * freq + seed) + 0.2 * Math.sin(px * freq * 2.7 + seed * 3));
        x.lineTo(px, y);
      }
      x.lineTo(wCss, H);
      x.closePath();
      x.fill();
    };
    layer('#a9d8b8', 0.72, 0.2, 0.006, 1);
    layer('#8cc89c', 0.82, 0.16, 0.009, 4);
    return c;
  }

  private tileFor(i: number): HTMLCanvasElement {
    let t = this.tiles.get(i);
    if (t) return t;
    const g = this.game!;
    const cam = this.cam, k = this.k;
    const h = g.terrain.heights;
    let maxH = -Infinity, minH = Infinity;
    for (let j = 0; j < h.length; j++) {
      maxH = Math.max(maxH, h[j]!);
      minH = Math.min(minH, h[j]!);
    }
    this.tileTop = maxH + 1;
    this.tileBot = minH - 3;
    const tw = TILE / (cam.ppm * k); // world width of a tile
    const th = (this.tileTop - this.tileBot) * cam.ppm * k;
    t = this.makeCanvas(TILE, th);
    const x = t.getContext('2d')!;
    const x0 = i * tw;
    const S = cam.ppm * k;
    x.setTransform(S, 0, 0, -S, -x0 * S, this.tileTop * S);
    const a = Math.max(0, Math.floor(x0 / RES) - 1), b = Math.min(h.length - 1, Math.ceil((x0 + tw) / RES) + 1);
    paintGround(x, g, a, b, this.tileBot);
    this.stale.delete(i);
    this.tiles.set(i, t);
    this.tileOrder.push(i);
    if (this.tileOrder.length > 8) {
      const old = this.tileOrder.shift()!;
      this.tiles.delete(old);
    }
    return t;
  }

  private game: Game | null = null;

  // ---------------------------------------------------------------- frame

  /** Set the world->screen transform (world units). */
  private worldXf(): void {
    const c = this.cam, K = this.k * c.ppm;
    this.ctx.setTransform(K, 0, 0, -K, this.k * (c.w / 2 - (c.x + c.sx) * c.ppm), this.k * (c.h / 2 + (c.y + c.sy) * c.ppm));
  }
  /** Local transform for a body at (x,y,angle) with optional uniform scale. */
  private bodyXf(x: number, y: number, a: number, s = 1): void {
    const c = this.cam, K = this.k * c.ppm * s;
    const co = Math.cos(a), si = Math.sin(a);
    const X0 = this.k * (c.ppm * (x - c.x - c.sx) + c.w / 2), Y0 = this.k * (c.h / 2 - c.ppm * (y - c.y - c.sy));
    this.ctx.setTransform(K * co, -K * si, -K * si, -K * co, X0, Y0);
  }
  private screenXf(): void {
    this.ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
  }

  render(g: Game, dt: number, ui: UiState): void {
    if (g !== this.game) {
      // a new world (reset): the cached ground tiles show the old terrain and must go
      this.tiles.clear();
      this.tileOrder.length = 0;
      this.stale.clear();
    }
    this.game = g;
    this.markStaleTiles(g);
    this.frame++;
    this.t += dt;
    const ctx = this.ctx, cam = this.cam;
    g.shake.offset(this.t, this.sv);
    cam.sx = this.sv.x;
    cam.sy = this.sv.y;

    const room = roomAt(cam.x);
    if (room >= 0) {
      // inside a building
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#1d1712';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      drawRoom(this, g, room);
    } else {
      // sky
      if (!this.sky) this.sky = this.buildSky();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.sky, 0, 0);
      if (!this.hills) this.hills = this.buildHills();
      const off = -(cam.x - cam.halfW) * cam.ppm * 0.25 * this.k;
      ctx.drawImage(this.hills, Math.round(off), Math.round(cam.sy * cam.ppm * this.k * 0.2));
      this.skyTint(g);
      // the town (behind the ground line)
      drawBackdrop(this, g);
    }

    // ground tiles
    this.drawGround(g);
    this.worldXf();
    drawWorldExtras(this, g, 'back');
    for (const z of g.zones) this.drawZoneBack(z);

    // soft contact shadows on the ground (things, people, the wizard)
    this.shadows(g);
    // objects
    ctx.lineJoin = 'round';
    for (const o of g.objs) if (o.alive) this.drawObj(g, o);
    this.worldXf();
    for (const o of g.objs) {
      if (!o.alive) continue;
      const v = o.fx.v;
      if (v[0]! + v[1]! + v[2]! + v[3]! + v[4]! > 0.02) this.drawObjEffectsWorld(o);
    }

    // creatures
    for (const c of g.creatures.list) if (c.alive) drawCreature(this, c, this.t);
    this.worldXf();
    drawGhost(this, g);
    // player
    this.worldXf();
    drawPlayer(this, g, this.t);
    this.worldXf();
    drawWorldExtras(this, g, 'front');

    // things to find, rampage skulls, job givers
    drawPickups(this, g);
    this.drawJobMarks(g);
    // projectiles
    for (const p of g.projs) if (p.alive) this.drawProj(p);

    // zones front + bolts
    this.worldXf();
    for (const z of g.zones) this.drawZoneFront(z);
    for (const b of g.bolts) this.drawBolt(b.x, b.y, b.seed, b.life);

    // particles
    this.drawParticles(g);

    // aim arc + telekinesis tether
    this.worldXf();
    if (g.aimActive) this.drawAim(g);
    if (g.grab && ui.grabFinger.active) this.drawTether(g);

    // night: darkness, then the lights (lamps, windows, fires) glowing through it; and a vignette
    this.lighting(g);
    // flash
    this.screenXf();
    drawOverlays(this, g, cam.w, cam.h);
    if (g.flash > 0.01) {
      ctx.globalAlpha = Math.min(0.75, g.flash);
      ctx.fillStyle = '#fffbe8';
      ctx.fillRect(0, 0, cam.w, cam.h);
      ctx.globalAlpha = 1;
    }
    this.drawPopups(g);
    drawWorldExtras(this, g, 'hud');
    this.drawControls(ui, g);
    this.drawGameHud(g, ui.chaosVisible);
  }

  /** Ground cells changed: their tiles get repainted (lazily, a few per frame). */
  private markStaleTiles(g: Game): void {
    const gr = g.ground;
    if (!gr.dirtyAny) return;
    const tw = TILE / (this.cam.ppm * this.k);
    for (let i = 0; i < gr.n; i++) {
      if (!gr.dirty[i]) continue;
      gr.dirty[i] = 0;
      const a = Math.floor((i * RES - RES) / tw), b = Math.floor(((i + 1) * RES + RES) / tw);
      for (let k = a; k <= b; k++) if (this.tiles.has(k)) this.stale.add(k);
    }
    gr.dirtyAny = false;
  }

  private drawGround(g: Game): void {
    const cam = this.cam, k = this.k, ctx = this.ctx;
    const tw = TILE / (cam.ppm * k);
    const left = cam.x + cam.sx - cam.halfW, right = cam.x + cam.sx + cam.halfW;
    const i0 = Math.max(0, Math.floor(left / tw)), i1 = Math.floor(right / tw);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let budget = 2;
    for (let i = i0; i <= i1; i++) {
      if (budget > 0 && this.stale.has(i)) {
        this.tiles.delete(i);
        budget--;
      }
      const t = this.tileFor(i);
      const sx = (i * tw - (cam.x + cam.sx)) * cam.ppm * k + (cam.w / 2) * k;
      const sy = (cam.h / 2 - (this.tileTop - cam.y - cam.sy) * cam.ppm) * k;
      ctx.drawImage(t, Math.floor(sx), Math.floor(sy));
    }
    // below the tiles: solid dirt
    const yb = (cam.h / 2 - (this.tileBot - cam.y - cam.sy) * cam.ppm) * k;
    if (yb < this.canvas.height) {
      ctx.fillStyle = pavedAt(cam.x) ? GRAVEL : DIRT;
      ctx.fillRect(0, Math.floor(yb) - 1, this.canvas.width, this.canvas.height - yb + 2);
    }
    void g;
  }

  // ---------------------------------------------------------------- objects

  private path(p: Float32Array, s: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(p[0]! * s, p[1]! * s);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]! * s, p[i + 1]! * s);
    ctx.closePath();
  }

  private drawObj(g: Game, o: Obj): void {
    const ctx = this.ctx;
    const s = o.fx.scale / o.builtScale;
    this.bodyXf(o.x, o.y, o.angle);
    const fade = o.fade >= 0 ? Math.max(0, o.fade / 0.6) : 1;
    if (fade < 1) ctx.globalAlpha = fade;
    const v = o.fx.v;
    if (o.tag === 'statue' && o.statue) {
      const ice = o.statue.kind === 'ice';
      if (ice) {
        this.path(o.poly, s);
        ctx.fillStyle = 'rgba(205,238,255,0.55)';
        ctx.fill();
      }
      drawStatueParts(this, o);
      this.bodyXf(o.x, o.y, o.angle);
      if (ice) {
        this.path(o.poly, s);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.07;
        ctx.stroke();
      } else if (v[FUNGUS]! > 0.02) this.fungusSpots(g, o, s);
      if (o.fx.charred) {
        this.path(o.poly, s);
        ctx.fillStyle = 'rgba(40,32,28,0.6)';
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (o.tag === 'bracket') {
      this.path(o.poly, s);
      ctx.fillStyle = o.fill;
      ctx.fill();
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = 0.035;
      ctx.stroke();
      // growth rings of a tinder fungus
      ctx.strokeStyle = 'rgba(60,40,25,0.5)';
      ctx.lineWidth = 0.018;
      ctx.beginPath();
      for (let k = 1; k <= 2; k++) ctx.ellipse(0, -0.05, 0.22 * (1 - k * 0.3), 0.1 * (1 - k * 0.3), 0, Math.PI, 0, true);
      ctx.stroke();
      if (fade < 1) ctx.globalAlpha = 1;
      return;
    }
    if (o.tag === 'mushroom') {
      this.drawMushroomObj(o, s);
      ctx.globalAlpha = 1;
      return;
    }
    if (o.look && drawLook(this, o, s)) {
      if (v[FUNGUS]! > 0.02) this.fungusSpots(g, o, s);
      if (fade < 1) ctx.globalAlpha = 1;
      return;
    }
    if (FUNNY_TAGS.has(o.tag)) {
      drawFunny(this, o, s, this.t);
      if (v[FUNGUS]! > 0.02) this.fungusSpots(g, o, s);
      if (fade < 1) ctx.globalAlpha = 1;
      return;
    }
    this.path(o.poly, s);
    ctx.fillStyle = o.mat.id === 'glass' ? 'rgba(190,232,242,0.72)' : o.fill;
    if (o.mat.id === 'glass' && v[FROZEN]! > 0.3) ctx.fillStyle = 'rgba(220,244,255,0.85)';
    ctx.fill();
    // the material's texture (grain, speckle, brushing...), turning with the object
    const tn = texFor(o.mat.id);
    if (tn && o.radius > 0.1) {
      const pat = this.tex.pattern(tn, tn === 'plastic' ? 1.6 : 0.9);
      if (pat) {
        ctx.globalAlpha = fade * (tn === 'plastic' ? 0.8 : 0.6);
        ctx.fillStyle = pat;
        ctx.fill();
        ctx.globalAlpha = fade;
      }
    }
    if (o.fx.charred && v[FIRE]! > 0.04) {
      // glowing embers in the charcoal
      ctx.fillStyle = `rgba(255,120,40,${0.25 + 0.2 * Math.sin(this.t * 6 + o.id)})`;
      ctx.fill();
    }
    ctx.strokeStyle = o.stroke;
    ctx.lineWidth = 0.045;
    ctx.stroke(); // same path: one path build per object
    // material details (inside the outline)
    if (o.radius > 0.12) this.detail(o, s, g);
    // effect overlays in local space
    if (v[FUNGUS]! > 0.02) this.fungusSpots(g, o, s);
    if (v[WET]! > 0.15) {
      // glossy highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      const r = o.radius * s * 0.45;
      ctx.moveTo(-r, r * 0.6);
      ctx.lineTo(-r * 0.2, r * 0.9);
      ctx.stroke();
    }
    if (v[FROZEN]! > 0.25) {
      this.path(o.poly, s);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.07;
      ctx.stroke();
    }
    if (v[ELEC]! > 0.15) this.zigzags(o, s);
    if (fade < 1) ctx.globalAlpha = 1;
  }

  private detail(o: Obj, s: number, g: Game): void {
    const ctx = this.ctx, p = o.poly;
    const r = o.radius * s;
    if (o.tag === 'car') {
      // wheels, windows line, lights (in the body's frame, which is ~2.9 x 0.64)
      const burnt = o.fx.charred;
      // the cabin's windows
      ctx.fillStyle = burnt ? '#2a2220' : 'rgba(190,228,242,0.9)';
      ctx.beginPath();
      ctx.moveTo(-0.62 * s, 0.14 * s);
      ctx.lineTo(-0.5 * s, 0.47 * s);
      ctx.lineTo(0.42 * s, 0.47 * s);
      ctx.lineTo(0.75 * s, 0.14 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(-0.08 * s, 0.14 * s, 0.07 * s, 0.33 * s);
      if (g.vehicle.car === o) {
        // the wizard's hat in the window
        ctx.fillStyle = '#6e5a43';
        ctx.beginPath();
        ctx.moveTo(-0.35 * s, 0.2 * s);
        ctx.lineTo(0.05 * s, 0.2 * s);
        ctx.lineTo(-0.1 * s, 0.6 * s);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#1f1d1c';
      for (const wx of [-0.9, 0.9]) {
        ctx.beginPath();
        ctx.arc(wx * s, -0.32 * s, 0.27 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = burnt ? '#3b3330' : '#9aa0a6';
        ctx.beginPath();
        ctx.arc(wx * s, -0.32 * s, 0.12 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f1d1c';
      }
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(1.32 * s, 0.0, 0.12 * s, 0.12 * s);
      ctx.fillStyle = '#d64541';
      ctx.fillRect(-1.44 * s, 0.0, 0.1 * s, 0.12 * s);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(-0.1 * s, -0.25 * s);
      ctx.lineTo(-0.1 * s, 0.28 * s);
      ctx.stroke();
      return;
    }
    if (o.tag === 'bin') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(-0.32 * s, 0.33 * s, 0.64 * s, 0.1 * s);
      ctx.fillRect(-0.08 * s, 0.43 * s, 0.16 * s, 0.04 * s);
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      for (const vx of [-0.15, 0, 0.15]) {
        ctx.moveTo(vx * s, -0.35 * s);
        ctx.lineTo(vx * s, 0.25 * s);
      }
      ctx.stroke();
      return;
    }
    if (o.tag === 'bush') {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      for (let k = 0; k < 6; k++) {
        ctx.beginPath();
        ctx.arc((hash01(o.id, k) - 0.5) * r * 1.2, (hash01(o.id, k + 7) - 0.3) * r * 0.8, r * 0.18, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    if (o.tag === 'hydrant') {
      ctx.fillStyle = '#e8e2d6';
      ctx.fillRect(-0.2 * s, 0.2 * s, 0.4 * s, 0.08 * s);
      ctx.fillRect(-0.26 * s, -0.02 * s, 0.52 * s, 0.1 * s);
      return;
    }
    if (o.holds && o.holds.kind === 'tool' && o.holds.id === 'bomb') {
      // the dynamite crate
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(-0.3 * s, -0.08 * s, 0.6 * s, 0.16 * s);
    }
    if (o.tag === 'tnt' && o.mat.id === 'tnt') {
      ctx.fillStyle = '#f4efe6';
      ctx.fillRect(-0.3 * s, -0.08 * s, 0.6 * s, 0.16 * s);
      ctx.fillStyle = '#2b2622';
      ctx.fillRect(-0.025 * s, -0.06 * s, 0.05 * s, 0.08 * s);
      ctx.fillRect(-0.025 * s, 0.035 * s, 0.05 * s, 0.03 * s);
      ctx.strokeStyle = '#7a1c17';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(-0.3 * s, 0.24 * s);
      ctx.lineTo(0.3 * s, 0.24 * s);
      ctx.moveTo(-0.3 * s, -0.24 * s);
      ctx.lineTo(0.3 * s, -0.24 * s);
      ctx.stroke();
      // fuse
      ctx.strokeStyle = '#3b3330';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(0, 0.39 * s);
      ctx.quadraticCurveTo(0.08 * s, 0.5 * s, 0.03 * s, 0.56 * s);
      ctx.stroke();
      return;
    }
    if (o.tag === 'crate') {
      ctx.strokeStyle = o.stroke;
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(p[0]! * s, p[1]! * s);
      ctx.lineTo(p[4]! * s, p[5]! * s);
      ctx.moveTo(p[2]! * s, p[3]! * s);
      ctx.lineTo(p[6]! * s, p[7]! * s);
      ctx.stroke();
      return;
    }
    const id = o.mat.id;
    if (id === 'wood' && r > 0.15) {
      ctx.strokeStyle = o.stroke;
      ctx.globalAlpha *= 0.35;
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.1);
      ctx.lineTo(r * 0.4, r * 0.12);
      ctx.moveTo(-r * 0.3, -r * 0.15);
      ctx.lineTo(r * 0.55, -r * 0.13);
      ctx.stroke();
      ctx.globalAlpha = o.fade >= 0 ? Math.max(0, o.fade / 0.6) : 1;
    } else if (id === 'glass') {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.3);
      ctx.lineTo(r * 0.1, r * 0.3);
      ctx.stroke();
    } else if (id === 'metal' && r > 0.2) {
      ctx.fillStyle = o.stroke;
      for (let i = 0; i < p.length && i < 8; i += 2) {
        ctx.beginPath();
        ctx.arc(p[i]! * s * 0.78, p[i + 1]! * s * 0.78, 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === 'hay') {
      ctx.strokeStyle = '#b8951f';
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const hx = (hash01(o.id, i) - 0.5) * r, hy = (hash01(o.id, i + 5) - 0.5) * r * 0.8;
        ctx.moveTo(hx - 0.08, hy);
        ctx.lineTo(hx + 0.08, hy + 0.03);
      }
      ctx.stroke();
    } else if (id === 'stone' && r > 0.25) {
      ctx.fillStyle = o.stroke;
      ctx.globalAlpha *= 0.3;
      ctx.beginPath();
      ctx.arc(-r * 0.3, r * 0.1, 0.035, 0, Math.PI * 2);
      ctx.arc(r * 0.35, -r * 0.15, 0.03, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = o.fade >= 0 ? Math.max(0, o.fade / 0.6) : 1;
    } else if (id === 'ice') {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, r * 0.2);
      ctx.lineTo(r * 0.1, r * 0.4);
      ctx.stroke();
    }
  }

  private drawMushroomObj(o: Obj, s: number): void {
    const ctx = this.ctx;
    const p = o.poly;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < p.length; i += 2) {
      minY = Math.min(minY, p[i]!);
      maxY = Math.max(maxY, p[i]!);
    }
    minY *= s;
    maxY *= s;
    const h = maxY - minY;
    // stem
    ctx.fillStyle = '#f4e6d2';
    ctx.strokeStyle = '#8a7356';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(-0.28 * s, minY);
    ctx.lineTo(0.28 * s, minY);
    ctx.lineTo(0.22 * s, minY + h * 0.6);
    ctx.lineTo(-0.22 * s, minY + h * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // cap
    const capBase = minY + h * 0.48;
    ctx.fillStyle = o.fx.charred ? '#3b2a26' : o.fill;
    ctx.beginPath();
    ctx.moveTo(-0.85 * s, capBase);
    ctx.bezierCurveTo(-0.85 * s, maxY + 0.15 * s, 0.85 * s, maxY + 0.15 * s, 0.85 * s, capBase);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = o.stroke;
    ctx.stroke();
    ctx.fillStyle = '#fff7ea';
    for (const [dx, dy, r] of [[-0.4, 0.25, 0.1], [0.1, 0.42, 0.12], [0.5, 0.2, 0.08], [-0.1, 0.12, 0.07]] as const) {
      ctx.beginPath();
      ctx.arc(dx * s, capBase + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // goofy face remains
    ctx.fillStyle = '#2b2622';
    ctx.beginPath();
    ctx.arc(-0.08 * s, minY + h * 0.33, 0.035, 0, Math.PI * 2);
    ctx.arc(0.08 * s, minY + h * 0.33, 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  private fungusSpots(g: Game, o: Obj, s: number): void {
    const ctx = this.ctx;
    const f = o.fx.v[FUNGUS]!;
    if (!o.spots) {
      // up to 7 stable points inside the polygon (computed once)
      const pts: number[] = [];
      const p = o.poly;
      for (let i = 0; i < 40 && pts.length < 14; i++) {
        const u = hash01(o.id, i * 2), w = hash01(o.id, i * 2 + 1);
        const a = Math.floor(u * (p.length / 2));
        const b = (a + 1) % (p.length / 2);
        // random point in triangle (centroid, a, b)
        const r1 = Math.sqrt(w), r2 = hash01(o.id, i + 99);
        const x = (1 - r1) * 0 + r1 * (1 - r2) * p[a * 2]! + r1 * r2 * p[b * 2]!;
        const y = (1 - r1) * 0 + r1 * (1 - r2) * p[a * 2 + 1]! + r1 * r2 * p[b * 2 + 1]!;
        pts.push(x * 0.8, y * 0.8);
      }
      o.spots = new Float32Array(pts);
    }
    const n = Math.min(o.spots.length / 2, Math.ceil(f * 8));
    const strain = o.fx.strain, sd = strainDef(strain);
    const k = Math.min(1, o.radius * 2);
    if (strain === MERULE) {
      // mérule (dry rot): creeping mycelium, then flat rust-brown fruiting bodies with white margins
      const m = Math.min(n, 4);
      for (let i = 0; i < m; i++) {
        const r = (0.07 + 0.13 * f) * (0.6 + 0.4 * hash01(o.id, i + 50)) * k;
        drawMerule(ctx, o.spots[i * 2]! * s, o.spots[i * 2 + 1]! * s, r, o.id * 13 + i, f * (0.7 + 0.3 * hash01(o.id, i + 51)));
      }
    } else if (strain === ARMILLAIRE || strain === CORDYCEPS) {
      // dark rhizomorph threads (armillaire) or orange threads (cordyceps) over the surface
      ctx.strokeStyle = strain === ARMILLAIRE ? 'rgba(45,30,18,0.8)' : 'rgba(255,154,46,0.8)';
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      for (let i = 0; i + 1 < n; i++) {
        ctx.moveTo(o.spots[i * 2]! * s, o.spots[i * 2 + 1]! * s);
        ctx.quadraticCurveTo(0, 0, o.spots[i * 2 + 2]! * s, o.spots[i * 2 + 3]! * s);
      }
      ctx.stroke();
      if (strain === ARMILLAIRE && f > 0.3) {
        // foxfire: the mycelium glows faintly
        ctx.fillStyle = `rgba(170,255,140,${0.25 + 0.15 * Math.sin(this.t * 2 + o.id)})`;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = o.spots[i * 2]! * s, y = o.spots[i * 2 + 1]! * s;
          ctx.moveTo(x + 0.03, y);
          ctx.arc(x, y, 0.03, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    } else {
      ctx.fillStyle = strain === COPRIN ? 'rgba(30,30,38,0.7)' : sd.tint;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const r = (0.035 + 0.07 * f) * (0.6 + 0.4 * hash01(o.id, i + 50)) * k;
        const x = o.spots[i * 2]! * s, y = o.spots[i * 2 + 1]! * s;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    void g;
  }

  private zigzags(o: Obj, s: number): void {
    const ctx = this.ctx;
    const r = o.radius * s * 0.8;
    const seed = this.frame >> 1;
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? 'rgba(255,230,60,0.45)' : '#fff8a8';
      ctx.lineWidth = pass === 0 ? 0.11 : 0.04;
      ctx.beginPath();
      for (let z = 0; z < 2; z++) {
        let x = -r, y = (hash01(o.id + z * 31, seed) - 0.5) * r;
        ctx.moveTo(x, y);
        for (let i = 1; i <= 5; i++) {
          x = -r + (2 * r * i) / 5;
          y = (hash01(o.id + i * 7 + z * 31, seed) - 0.5) * r * 1.2;
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
  }

  /** World-space top (or bottom) of an object's outline at world x; also caches the world x-extent. */
  private extMin = 0;
  private extMax = 0;
  private surfaceAt(o: Obj, wx: number, top: boolean): number {
    const p = o.poly, s = o.fx.scale / o.builtScale;
    const c = Math.cos(o.angle), sn = Math.sin(o.angle);
    const n = p.length / 2;
    let best = top ? -Infinity : Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = o.x + (p[i * 2]! * c - p[i * 2 + 1]! * sn) * s, ay = o.y + (p[i * 2]! * sn + p[i * 2 + 1]! * c) * s;
      const bx = o.x + (p[j * 2]! * c - p[j * 2 + 1]! * sn) * s, by = o.y + (p[j * 2]! * sn + p[j * 2 + 1]! * c) * s;
      if ((wx < ax && wx < bx) || (wx > ax && wx > bx) || ax === bx) continue;
      const y = ay + ((by - ay) * (wx - ax)) / (bx - ax);
      if (top ? y > best : y < best) best = y;
    }
    return Number.isFinite(best) ? best : o.y;
  }
  private atX(i: number, n: number): number {
    return n === 1 ? (this.extMin + this.extMax) / 2 : this.extMin + ((this.extMax - this.extMin) * i) / (n - 1);
  }
  private extent(o: Obj): void {
    const p = o.poly, s = o.fx.scale / o.builtScale;
    const c = Math.cos(o.angle), sn = Math.sin(o.angle);
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const x = o.x + (p[i]! * c - p[i + 1]! * sn) * s;
      if (x < mn) mn = x;
      if (x > mx) mx = x;
    }
    // keep effects off the very edges
    const pad = (mx - mn) * 0.15;
    this.extMin = mn + pad;
    this.extMax = mx - pad;
  }

  /** Flames, mushroom caps, icicles and drips are drawn upright in world space, on the real outline. */
  private drawObjEffectsWorld(o: Obj): void {
    const v = o.fx.v;
    const ctx = this.ctx;
    const r = o.radius * (o.fx.scale / o.builtScale);
    const needs = v[FIRE]! > 0.03 || v[FUNGUS]! >= 0.4 || (v[FROZEN]! > 0.3 && r > 0.15);
    if (needs) this.extent(o);
    if (v[FIRE]! > 0.03) {
      const n = Math.max(1, Math.min(5, Math.round((this.extMax - this.extMin) * 2.2 + 1)));
      const f = v[FIRE]!;
      for (let i = 0; i < n; i++) {
        const fx = this.atX(i, n);
        const fl = 0.75 + 0.25 * Math.sin(this.t * 17 + i * 2.1 + o.id);
        const h = (0.25 + 0.55 * f) * fl * Math.min(1.3, 0.5 + r);
        const w = 0.13 + 0.12 * f;
        this.flame(fx, this.surfaceAt(o, fx, true) - 0.08, w, h, i + o.id);
      }
    }
    if (v[FUNGUS]! >= 0.4) this.fruitingBodies(o, r);
    if (v[FROZEN]! > 0.3 && r > 0.15) {
      const n = Math.max(1, Math.min(4, Math.round((this.extMax - this.extMin) * 2 + 1)));
      ctx.fillStyle = '#eaf8ff';
      ctx.strokeStyle = '#9fd4ee';
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ix = this.atX(i, n);
        const bot = this.surfaceAt(o, ix, false) + 0.01;
        const len = (0.14 + 0.14 * hash01(o.id, i)) * v[FROZEN]!;
        ctx.moveTo(ix - 0.05, bot);
        ctx.lineTo(ix + 0.05, bot);
        ctx.lineTo(ix, bot - len);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }
    if (v[WET]! > 0.3) {
      ctx.fillStyle = '#5aa9f0';
      const ph = (this.t * 1.5 + o.id * 0.37) % 1;
      ctx.beginPath();
      ctx.arc(o.x + (hash01(o.id, 3) - 0.5) * r, o.y - r * 0.55 - ph * 0.3, 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
    if (v[ACID]! > 0.05) {
      ctx.strokeStyle = '#7fd43a';
      ctx.fillStyle = 'rgba(155,225,93,0.5)';
      ctx.lineWidth = 0.025;
      for (let i = 0; i < 3; i++) {
        const ph = (this.t * 0.8 + i * 0.33 + o.id * 0.1) % 1;
        const bx = o.x + (hash01(o.id, i + 20) - 0.5) * r * 1.3, by = o.y + (ph - 0.3) * r * 1.2;
        const br = 0.04 + 0.05 * hash01(o.id, i + 40);
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  /** Mushrooms growing on an object, drawn upright on its real outline, one look per species. */
  private fruitingBodies(o: Obj, r: number): void {
    const ctx = this.ctx, v = o.fx.v, strain = o.fx.strain, sd = strainDef(strain);
    const f = v[FUNGUS]!;
    const k = Math.min(1, (f - 0.4) / 0.5);
    const w = this.extMax - this.extMin;
    if (strain === PUFFBALL) {
      // white puffballs swelling all over the top: they lift the object like balloons
      const n = Math.max(1, Math.min(4, Math.round(w * 2 + 1)));
      for (let i = 0; i < n; i++) {
        const mx = this.atX(i, n), my = this.surfaceAt(o, mx, true);
        const pr = (0.1 + 0.25 * k) * (0.7 + 0.3 * hash01(o.id, i)) * Math.min(1.4, 0.6 + r);
        ctx.fillStyle = sd.cap;
        ctx.strokeStyle = sd.capDark;
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.arc(mx, my + pr * 0.85, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = sd.capDark;
        for (let q = 0; q < 3; q++) ctx.fillRect(mx + (hash01(o.id, i * 5 + q) - 0.5) * pr, my + pr * (0.6 + hash01(o.id, q + 9) * 0.6), 0.02, 0.02);
      }
      return;
    }
    if (strain === AMADOU) {
      // hoof-shaped tinder brackets sticking out of the sides
      for (const side of [-1, 1]) {
        const bx = side < 0 ? this.extMin - w * 0.15 : this.extMax + w * 0.15;
        const by = o.y + (hash01(o.id, side + 3) - 0.3) * r * 0.6;
        const bw = (0.12 + 0.16 * k) * Math.min(1.3, 0.6 + r);
        ctx.fillStyle = sd.cap;
        ctx.strokeStyle = sd.capDark;
        ctx.lineWidth = 0.022;
        ctx.beginPath();
        ctx.moveTo(bx, by + bw * 0.5);
        ctx.quadraticCurveTo(bx + side * bw * 1.4, by + bw * 0.45, bx + side * bw * 1.2, by - bw * 0.1);
        ctx.lineTo(bx, by - bw * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(60,40,25,0.6)';
        ctx.beginPath();
        ctx.moveTo(bx + side * bw * 0.3, by + bw * 0.3);
        ctx.lineTo(bx + side * bw * 1, by + bw * 0.25);
        ctx.stroke();
      }
      return;
    }
    if (strain === MERULE) return; // mérule spreads flat (drawn as pancakes on the surface)
    const n = Math.max(1, Math.min(strain === ARMILLAIRE ? 5 : 3, Math.round(w * (strain === ARMILLAIRE ? 3 : 1.6) + 1)));
    for (let i = 0; i < n; i++) {
      const mx = this.atX(i, n);
      const my = this.surfaceAt(o, mx, true) - 0.02;
      const cs = (0.14 + 0.08 * hash01(o.id, i)) * (0.4 + 0.6 * k);
      if (strain === CORDYCEPS) {
        // tall orange clubs
        ctx.strokeStyle = sd.cap;
        ctx.lineWidth = cs * 0.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.quadraticCurveTo(mx + cs * 0.8 * Math.sin(this.t + i), my + cs * 1.6, mx + cs * 0.3, my + cs * 3 * (0.5 + k * 0.5));
        ctx.stroke();
        ctx.lineCap = 'butt';
        continue;
      }
      drawMiniShroom(ctx, strain, mx, my, cs * (strain === ARMILLAIRE ? 1 : 1.3), sd.cap, sd.capDark, sd.stem);
      if (strain === COPRIN && k > 0.5) {
        // dripping black ink
        const ph = (this.t * 0.8 + i * 0.37) % 1;
        ctx.fillStyle = '#1b1b22';
        ctx.beginPath();
        ctx.arc(mx + 0.05, my + cs * 0.6 - ph * 0.3, 0.025, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /**
   * A flame standing on (x, y), w half-width, h height: a column of soft, transparent circles that
   * keep rising, shrinking and cooling (yellow at the base, orange, then red at the top) and fade
   * out. Each circle loops on its own phase, so the flame keeps moving. No allocation.
   */
  flame(x: number, y: number, w: number, h: number, seed: number): void {
    const ctx = this.ctx, t = this.t;
    const n = 7;
    const speed = 1.6 + (seed % 5) * 0.08;
    for (let k = 0; k < n; k++) {
      // 0 at the base -> 1 at the tip
      const p = (t * speed + k / n + seed * 0.137) % 1;
      const sway = Math.sin(t * 5 + k * 1.9 + seed) * w * 0.35 * p;
      const cx = x + sway + Math.sin(k * 2.3 + seed) * w * 0.25 * (1 - p);
      const cy = y + p * h * 0.9 + w * 0.4;
      const r = w * (1.05 - p * 0.75);
      const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
      ctx.fillStyle = p < 0.3 ? FLAME_RGBA[0]! : p < 0.6 ? FLAME_RGBA[1]! : FLAME_RGBA[2]!;
      ctx.globalAlpha = Math.max(0, fade) * 0.55;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // a small bright heart at the base
    ctx.globalAlpha = 0.5 + 0.15 * Math.sin(t * 17 + seed);
    ctx.fillStyle = '#ffd25a';
    ctx.beginPath();
    ctx.arc(x, y + w * 0.45, w * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- projectiles, zones, decals

  private drawProj(p: Projectile): void {
    const ctx = this.ctx;
    this.bodyXf(p.x, p.y, p.angle);
    if (p.type === 'nuke') {
      // a little yellow drum with the trefoil, blinking
      ctx.fillStyle = '#f2c230';
      ctx.strokeStyle = '#2b2622';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.2, 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2b2622';
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3 + Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 0.12, a - 0.45, a + 0.45);
        ctx.closePath();
        ctx.fill();
      }
      if (Math.floor(this.t * 8) % 2 === 0) {
        ctx.fillStyle = '#ff3b30';
        ctx.beginPath();
        ctx.arc(0, 0.16, 0.035, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.type === 'grenade') {
      ctx.fillStyle = '#4d6b2e';
      ctx.strokeStyle = '#1f2a14';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.11, 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#33461f';
      ctx.beginPath();
      ctx.moveTo(-0.11, 0);
      ctx.lineTo(0.11, 0);
      ctx.moveTo(0, -0.14);
      ctx.lineTo(0, 0.14);
      ctx.stroke();
      ctx.fillStyle = '#8a8f96';
      ctx.fillRect(-0.04, 0.12, 0.08, 0.06);
      if (p.fuse < 0.4 && Math.sin(this.t * 30) > 0) {
        ctx.fillStyle = '#ff5a3c';
        ctx.beginPath();
        ctx.arc(0, 0, 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    if (p.type === 'bomb') {
      ctx.fillStyle = '#2b2b33';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, 0, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5a5a66';
      ctx.beginPath();
      ctx.arc(-0.06, 0.06, 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#444';
      ctx.fillRect(-0.05, 0.17, 0.1, 0.07);
      // fuse spark blinks faster as it burns down
      const rate = p.fuse < 0.5 ? 18 : 7;
      const on = Math.sin(this.t * rate) > -0.3;
      this.worldXf();
      const sx = p.x - Math.sin(p.angle) * 0.27, sy = p.y + Math.cos(p.angle) * 0.27;
      ctx.fillStyle = on ? '#ffe066' : '#ff8c2a';
      ctx.beginPath();
      ctx.arc(sx, sy, on ? 0.08 : 0.05, 0, Math.PI * 2);
      ctx.fill();
      if (p.fuse < 0.5) {
        ctx.strokeStyle = 'rgba(255,80,40,0.6)';
        ctx.lineWidth = 0.04;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.3 + (0.5 - p.fuse) * 0.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.type === 'rocket') {
      this.worldXf();
      const v = p.body.linvel();
      const a = Math.atan2(v.y, v.x);
      this.bodyXf(p.x, p.y, a);
      ctx.fillStyle = '#8a9a5b';
      ctx.strokeStyle = '#2b2622';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(0.32, 0);
      ctx.lineTo(0.16, 0.08);
      ctx.lineTo(-0.25, 0.08);
      ctx.lineTo(-0.25, -0.08);
      ctx.lineTo(0.16, -0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d6423a';
      ctx.fillRect(-0.32, -0.12, 0.1, 0.24);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(-0.36, 0, 0.07 + 0.03 * Math.sin(this.t * 40), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const def = potionFor(p.potion);
      ctx.fillStyle = def.color;
      ctx.strokeStyle = '#2a3440';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.arc(0, -0.03, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dfeef5';
      ctx.fillRect(-0.05, 0.1, 0.1, 0.12);
      ctx.strokeRect(-0.05, 0.1, 0.1, 0.12);
      ctx.fillStyle = '#9b6a3c';
      ctx.fillRect(-0.055, 0.2, 0.11, 0.05);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.arc(-0.05, 0.02, 0.04, 0, Math.PI * 2);
      ctx.fill();
      if (def.fungal) {
        // a little mushroom floating in the flask
        drawMiniShroom(ctx, def.strain, 0, -0.09, 0.07, strainDef(def.strain).cap, strainDef(def.strain).capDark, strainDef(def.strain).stem);
      }
    }
    this.worldXf();
  }

  private drawZoneBack(z: Zone): void {
    const ctx = this.ctx;
    const def = potionFor(z.potion);
    const a = Math.min(1, z.life / 0.5) * Math.min(1, (z.max - z.life) / 0.15 + 0.3);
    ctx.globalAlpha = 0.28 * a;
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r * (0.9 + 0.05 * Math.sin(this.t * 3 + z.seed)), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawZoneFront(z: Zone): void {
    const ctx = this.ctx;
    const def = potionFor(z.potion);
    const a = Math.min(1, z.life / 0.5);
    ctx.globalAlpha = 0.85 * a;
    const t = this.t;
    if (z.eff === FIRE) {
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2 + z.seed;
        const rr = z.r * (0.25 + 0.6 * hash01(z.seed, i));
        const x = z.x + Math.cos(ang) * rr, y = Math.max(z.y - z.r * 0.6, z.y + Math.sin(ang) * rr * 0.5);
        this.flame(x, y, 0.16, 0.45 + 0.25 * Math.sin(t * 13 + i), i);
      }
    } else if (z.eff === FUNGUS || z.eff === FROZEN || z.eff === ACID || z.eff === WET) {
      // puffy cloud blobs
      ctx.fillStyle = z.eff === FROZEN ? '#e8f8ff' : z.eff === FUNGUS ? strainDef(z.strain).cap : def.color;
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + t * (0.3 + 0.2 * hash01(z.seed, i)) * (i % 2 ? 1 : -1);
        const rr = z.r * (0.3 + 0.5 * hash01(z.seed, i + 3));
        const br = z.r * (0.18 + 0.12 * hash01(z.seed, i + 6));
        ctx.globalAlpha = (z.eff === WET ? 0.35 : 0.45) * a;
        ctx.beginPath();
        ctx.arc(z.x + Math.cos(ang) * rr, z.y + Math.sin(ang) * rr * 0.6, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.9 * a;
      ctx.fillStyle = def.light;
      for (let i = 0; i < 10; i++) {
        const ph = (t * 0.7 + hash01(z.seed, i + 20)) % 1;
        const x = z.x + (hash01(z.seed, i + 30) - 0.5) * z.r * 1.6;
        const y = z.y - z.r * 0.4 + ph * z.r * 1.2;
        ctx.beginPath();
        if (z.eff === FROZEN) {
          ctx.fillRect(x - 0.05, y - 0.012, 0.1, 0.024);
          ctx.fillRect(x - 0.012, y - 0.05, 0.024, 0.1);
        } else ctx.arc(x, y, 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (z.eff === ELEC) {
      ctx.strokeStyle = '#fff27a';
      ctx.lineWidth = 0.05;
      const seed = this.frame >> 1;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        let x = z.x, y = z.y;
        ctx.moveTo(x, y);
        const ang = hash01(z.seed + k, seed) * Math.PI * 2;
        for (let i = 1; i <= 4; i++) {
          x = z.x + Math.cos(ang) * (z.r * i) / 4 + (hash01(k * 9 + i, seed) - 0.5) * 0.4;
          y = z.y + Math.sin(ang) * (z.r * i) / 4 * 0.7 + (hash01(k * 13 + i, seed) - 0.5) * 0.4;
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawBolt(x: number, y: number, seed: number, life: number): void {
    const ctx = this.ctx, cam = this.cam;
    const top = cam.y + cam.halfW + 8;
    ctx.globalAlpha = Math.min(1, life / 0.1);
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? 'rgba(255,240,120,0.5)' : '#ffffff';
      ctx.lineWidth = pass === 0 ? 0.3 : 0.08;
      ctx.beginPath();
      let px = x, py = top;
      ctx.moveTo(px, py);
      const n = 10;
      for (let i = 1; i <= n; i++) {
        py = top + ((y - top) * i) / n;
        px = x + (i < n ? (hash01(seed, i) - 0.5) * 1.4 : 0);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- particles

  /** Particles are drawn in batches: one path per run of (fill/stroke, colour, alpha band). */
  private batchMode = 0; // 0 none, 1 fill, 2 stroke
  private batchCol = -1;
  private batchA = -1;
  private batchW = 0;
  private flushBatch(): void {
    if (this.batchMode === 1) this.ctx.fill();
    else if (this.batchMode === 2) this.ctx.stroke();
    this.batchMode = 0;
  }
  private batch(mode: number, col: number, alpha: number, lineWidth = 0): void {
    const a = Math.ceil(Math.min(1, Math.max(0, alpha)) * 5) / 5; // 5 alpha bands
    if (mode === this.batchMode && col === this.batchCol && a === this.batchA && (mode === 1 || lineWidth === this.batchW)) return;
    this.flushBatch();
    const ctx = this.ctx;
    this.batchMode = mode;
    this.batchCol = col;
    this.batchA = a;
    this.batchW = lineWidth;
    ctx.globalAlpha = a;
    if (mode === 1) ctx.fillStyle = COLORS[col]!;
    else {
      ctx.strokeStyle = COLORS[col]!;
      ctx.lineWidth = lineWidth;
    }
    ctx.beginPath();
  }

  private drawParticles(g: Game): void {
    const P = g.particles, ctx = this.ctx;
    this.worldXf();
    this.batchMode = 0;
    this.batchCol = -1;
    const TAU = Math.PI * 2;
    for (let i = 0; i < P.n; i++) {
      const t = P.type[i]!;
      const life = P.life[i]!, max = P.max[i]!;
      const u = life / max; // 1 -> 0
      const x = P.x[i]!, y = P.y[i]!, s = P.size[i]!;
      const col = P.col[i]!;
      switch (t) {
        case P_DOT:
        case P_DROP:
        case P_POWDER:
          this.batch(1, col, u * 2);
          ctx.moveTo(x + s, y);
          ctx.arc(x, y, s, 0, TAU);
          break;
        case P_SHARD:
        case P_ICE:
        case P_CONFETTI: {
          this.batch(1, col, u * 2.5);
          const r = P.rot[i]!, c = Math.cos(r) * s, sn = Math.sin(r) * s;
          if (t === P_CONFETTI) {
            const sq = Math.abs(Math.cos(r * 2.3));
            ctx.rect(x - s, y - s * 0.6 * sq, s * 2, s * 1.2 * sq + 0.01);
          } else {
            ctx.moveTo(x + c, y + sn);
            ctx.lineTo(x - sn * 0.8, y + c * 0.8);
            ctx.lineTo(x - c * 0.9, y - sn * 0.9);
            ctx.lineTo(x + sn * 0.6, y - c * 0.6);
            ctx.closePath();
          }
          break;
        }
        case P_SMOKE: {
          this.batch(1, col, u * 0.55);
          const r = s * (1.6 - u * 0.6);
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
          break;
        }
        case P_SPARK:
          this.batch(2, col, u, 0.04);
          ctx.moveTo(x, y);
          ctx.lineTo(x - P.vx[i]! * 0.03, y - P.vy[i]! * 0.03);
          break;
        case P_FLAME: {
          // a soft transparent circle: yellow-orange when young, red as it rises, cools and fades
          const ci = u > 0.8 ? FLAME_RAMP[0]! : u > 0.6 ? FLAME_RAMP[1]! : u > 0.4 ? FLAME_RAMP[2]! : u > 0.2 ? FLAME_RAMP[3]! : FLAME_RAMP[4]!;
          this.batch(1, ci, Math.min(0.6, u * 0.8));
          const r = s * (0.5 + 0.7 * (1 - u));
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
          break;
        }
        case P_BUBBLE:
          this.batch(2, col, u * 2, 0.02);
          ctx.moveTo(x + s, y);
          ctx.arc(x, y, s, 0, TAU);
          break;
        case P_FEATHER: {
          this.batch(1, col, u * 2);
          const sw = Math.sin(P.rot[i]!) * 0.6;
          ctx.moveTo(x + sw * 0.1 + s * 1.6, y);
          ctx.ellipse(x + sw * 0.1, y, s * 1.6, s * 0.5, sw, 0, TAU);
          break;
        }
        case P_WOOL:
          this.batch(1, col, u * 2);
          ctx.moveTo(x + s, y);
          ctx.arc(x, y, s, 0, TAU);
          ctx.moveTo(x + s * 1.4, y + s * 0.3);
          ctx.arc(x + s * 0.7, y + s * 0.3, s * 0.7, 0, TAU);
          break;
        case P_RING: {
          this.batch(2, col, u * 0.8, Math.round((0.12 * u + 0.02) * 50) / 50);
          const r = s * (1.1 - u * 0.9);
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
          break;
        }
        case P_SPORE: {
          this.batch(1, col, u * 1.8);
          const sx = x + Math.sin(life * 5 + i) * 0.05;
          ctx.moveTo(sx + s, y);
          ctx.arc(sx, y, s, 0, TAU);
          break;
        }
        case P_ASH: {
          this.batch(1, col, Math.min(1, u * 3));
          const r = P.rot[i]!;
          const sw = Math.sin(life * 4 + i) * 0.04;
          ctx.rect(x + sw - s, y - s * 0.4 * Math.abs(Math.cos(r)), s * 2, s * 0.8 * Math.abs(Math.cos(r)) + 0.01);
          break;
        }
        case P_COIN: {
          // a spinning gold coin
          this.batch(1, col, Math.min(1, u * 8));
          const sq = Math.abs(Math.cos(P.rot[i]!)) * 0.8 + 0.2;
          ctx.moveTo(x + s * sq, y);
          ctx.ellipse(x, y, s * sq, s, 0, 0, TAU);
          break;
        }
        case P_BEE:
          this.batch(1, col, 1);
          ctx.moveTo(x + s, y);
          ctx.arc(x, y, s, 0, TAU);
          break;
        case P_PULP:
        case P_LEAF: {
          this.batch(1, col, Math.min(1, u * 3));
          const r = P.rot[i]!;
          ctx.moveTo(x + s * 1.4, y);
          ctx.ellipse(x, y, s * 1.4, s * 0.6, r, 0, TAU);
          break;
        }
        case P_BLOOD:
          this.batch(1, col, 1);
          ctx.moveTo(x + s, y);
          ctx.ellipse(x, y, s * 0.85, s * 1.15, Math.atan2(P.vy[i]!, P.vx[i]!), 0, TAU);
          break;
        case P_INK:
          this.batch(1, col, 1);
          ctx.moveTo(x + s, y);
          ctx.ellipse(x, y, s * 0.8, s * 1.2, 0, 0, TAU);
          break;
        case P_CASING: {
          this.batch(1, col, 1);
          const r = P.rot[i]!, c = Math.cos(r) * s, sn = Math.sin(r) * s;
          ctx.moveTo(x + c, y + sn);
          ctx.lineTo(x - sn * 0.5 + c, y + c * 0.5 + sn);
          ctx.lineTo(x - sn * 0.5 - c, y + c * 0.5 - sn);
          ctx.lineTo(x - c, y - sn);
          ctx.closePath();
          break;
        }
        case P_BUBBLE_FLOAT: {
          this.batch(2, col, Math.min(1, u * 2), 0.018);
          const bx = x + Math.sin(life * 2 + i) * 0.12;
          ctx.moveTo(bx + s, y);
          ctx.arc(bx, y, s, 0, TAU);
          break;
        }
      }
    }
    this.flushBatch();
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- aim & UI

  private drawAim(g: Game): void {
    const ctx = this.ctx;
    const h = g.hand({ x: 0, y: 0 });
    const v = throwVelocity(g.aimX, g.aimY, { x: 0, y: 0 });
    const n = predictTrajectory(h.x, h.y, v.x, v.y, GRAVITY, DT, 4, 40, this.arc, g.terrain.groundAt);
    const col = g.tool === 'potion' || g.tool === 'spore' ? potionFor(g.potion).color : '#ffffff';
    void DIRT;
    for (let i = 1; i < n; i++) {
      const x = this.arc[i * 2]!, y = this.arc[i * 2 + 1]!;
      ctx.globalAlpha = 0.9 - (i / n) * 0.6;
      ctx.fillStyle = '#2b2622';
      ctx.beginPath();
      ctx.arc(x, y, 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawTether(g: Game): void {
    const gr = g.grab;
    if (!gr) return;
    const ctx = this.ctx;
    const t = gr.body.translation();
    ctx.strokeStyle = 'rgba(180,140,255,0.5)';
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.moveTo(gr.tx, gr.ty);
    ctx.lineTo(t.x, t.y);
    ctx.stroke();
    ctx.strokeStyle = '#e4d6ff';
    ctx.lineWidth = 0.04;
    ctx.stroke();
    ctx.fillStyle = 'rgba(200,170,255,0.4)';
    ctx.beginPath();
    ctx.arc(gr.tx, gr.ty, 0.35 + 0.05 * Math.sin(this.t * 10), 0, Math.PI * 2);
    ctx.fill();
    // hand glow from player
    // the glow comes from the mushrooms on the wizard's staff
    const hx = g.player.x - g.player.facing * 0.23, hy = g.player.y + 1.12;
    ctx.strokeStyle = 'rgba(190,255,170,0.45)';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo((hx + t.x) / 2, Math.max(hy, t.y) + 1, t.x, t.y);
    ctx.stroke();
  }

  private wrapCache = new Map<string, string[]>();
  /** Split a long text into lines of at most ~30 characters (cached). */
  private wrapped(text: string): string[] {
    let w = this.wrapCache.get(text);
    if (w) return w;
    w = [];
    if (text.length <= 32) w.push(text);
    else {
      let line = '';
      for (const word of text.split(' ')) {
        if (line && line.length + word.length + 1 > 30) {
          w.push(line);
          line = word;
        } else line = line ? line + ' ' + word : word;
      }
      if (line) w.push(line);
    }
    if (this.wrapCache.size > 200) this.wrapCache.clear();
    this.wrapCache.set(text, w);
    return w;
  }

  private drawPopups(g: Game): void {
    const ctx = this.ctx, cam = this.cam;
    for (const p of g.popups.list) {
      if (!p.active) continue;
      const u = p.life / p.max;
      const pop = u > 0.85 ? 1 + (u - 0.85) * 3 : 1;
      const size = Math.round(cam.h * 0.06 * p.size * pop);
      ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // long lines (villagers' gossip) are wrapped and kept on screen
      const sx = cam.toScreenX(p.x);
      if (sx < -cam.w * 0.2 || sx > cam.w * 1.2) continue; // somewhere else (another room...)
      const lines = this.wrapped(p.text);
      const x = lines.length > 1 ? Math.max(cam.w * 0.22, Math.min(cam.w * 0.78, sx)) : sx;
      const y0 = cam.toScreenY(p.y) - ((lines.length - 1) * size * 1.15) / 2;
      ctx.globalAlpha = Math.min(1, u * 3);
      ctx.lineWidth = Math.max(3, size * 0.16);
      ctx.strokeStyle = '#2b2622';
      ctx.lineJoin = 'round';
      ctx.fillStyle = p.color;
      for (let k = 0; k < lines.length; k++) {
        const y = y0 + k * size * 1.15;
        ctx.strokeText(lines[k]!, x, y);
        ctx.fillText(lines[k]!, x, y);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Morning / evening glow and night (stars, the moon) over the cached sky. */
  private skyTint(g: Game): void {
    const ctx = this.ctx, cam = this.cam, d = g.daylight;
    this.screenXf();
    if (d < 0.75) {
      // dusk / dawn: orange near the horizon, then deep blue
      const dusk = Math.max(0, 1 - Math.abs(d - 0.45) / 0.3);
      if (dusk > 0) {
        ctx.fillStyle = `rgba(255,120,60,${0.28 * dusk})`;
        ctx.fillRect(0, cam.h * 0.25, cam.w, cam.h * 0.5);
      }
      const n = Math.max(0, 0.75 - d) / 0.75;
      ctx.fillStyle = `rgba(10,16,50,${0.85 * n})`;
      ctx.fillRect(0, 0, cam.w, cam.h);
      if (n > 0.4) {
        ctx.fillStyle = `rgba(255,255,255,${(n - 0.4) * 1.4})`;
        for (let i = 0; i < 60; i++) {
          const sx = hash01(i, 500) * cam.w, sy = hash01(i, 501) * cam.h * 0.55;
          const tw = 0.6 + 0.4 * Math.sin(this.t * 2 + i);
          ctx.fillRect(sx, sy, 1.5 * tw, 1.5 * tw);
        }
        ctx.fillStyle = `rgba(250,246,226,${(n - 0.4) * 1.6})`;
        ctx.beginPath();
        ctx.arc(cam.w * 0.18, cam.h * 0.16, cam.h * 0.045, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private shadows(g: Game): void {
    const ctx = this.ctx, cam = this.cam, img = this.tex.shadow;
    this.worldXf();
    const l = cam.x - cam.halfW - 2, r = cam.x + cam.halfW + 2;
    const one = (x: number, bottom: number, w: number): void => {
      if (x < l || x > r) return;
      const gy = g.terrain.groundAt(x);
      const h = bottom - gy;
      if (h > 2.5) return;
      const k = 1 - h / 2.5;
      ctx.globalAlpha = 0.55 * k;
      ctx.drawImage(img, x - w * 0.6, gy - 0.12, w * 1.2, 0.3);
    };
    for (const o of g.objs) if (o.alive && o.radius > 0.15) one(o.x, o.y - o.radius * 0.8, o.radius * 2);
    for (const c of g.creatures.list) if (c.alive) one(c.x, c.y - c.standH, 1.1);
    if (!g.vehicle.driving) one(g.player.x, g.player.y - 0.75, 0.9);
    ctx.globalAlpha = 1;
  }

  /** Day and night: a darkness wash, then additive glows for lamps, lit windows, fires and the staff. */
  private nightCv: HTMLCanvasElement | null = null;
  private holeImg: HTMLCanvasElement | null = null;

  /**
   * Day and night: at night a black filter covers the screen, with holes cut where the lights are
   * (lamps, fires, burning things, the wizard's staff). Drawn at a quarter of the resolution
   * (soft edges, cheap).
   */
  private lighting(g: Game): void {
    const ctx = this.ctx, cam = this.cam;
    const dark = 1 - g.daylight;
    const night = roomAt(cam.x) >= 0 ? 0 : Math.max(0, dark - 0.25) / 0.75; // indoors the lamp is on
    if (night > 0.02) {
      const W = this.canvas.width, H = this.canvas.height, q = 4;
      const cw = Math.max(1, Math.ceil(W / q)), ch = Math.max(1, Math.ceil(H / q));
      if (!this.nightCv || this.nightCv.width !== cw || this.nightCv.height !== ch) {
        this.nightCv = document.createElement('canvas');
        this.nightCv.width = cw;
        this.nightCv.height = ch;
      }
      if (!this.holeImg) {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const x = c.getContext('2d')!;
        const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(0,0,0,1)');
        gr.addColorStop(0.45, 'rgba(0,0,0,0.85)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = gr;
        x.fillRect(0, 0, 64, 64);
        this.holeImg = c;
      }
      const nc = this.nightCv.getContext('2d')!;
      nc.setTransform(1, 0, 0, 1, 0, 0);
      nc.globalCompositeOperation = 'source-over';
      nc.clearRect(0, 0, cw, ch);
      nc.fillStyle = `rgba(14,28,78,${0.55 * night})`; // a night-blue veil, holes where the lights are
      nc.fillRect(0, 0, cw, ch);
      // the same world transform as the screen, at a quarter of the size
      this.worldXf();
      const m = ctx.getTransform();
      nc.setTransform(m.a / q, m.b / q, m.c / q, m.d / q, m.e / q, m.f / q);
      nc.globalCompositeOperation = 'destination-out';
      const hole = this.holeImg;
      const l = cam.x - cam.halfW - 4, r = cam.x + cam.halfW + 4;
      const cut = (x: number, y: number, rad: number, a: number): void => {
        if (x < l || x > r) return;
        nc.globalAlpha = Math.min(1, a);
        nc.drawImage(hole, x - rad, y - rad, rad * 2, rad * 2);
      };
      const winCut = (x: number, y: number): void => cut(x, y, 1.5, 0.8);
      for (const it of g.backdrop.items) {
        if (it.x < l - 10 || it.x > r + 10) continue;
        if (it.kind === 'lamp' && it.cover > 0) cut(it.x, it.base + it.h - 0.6, 4.2, 1);
        // lit windows glow through the night
        if (it.layer === 'far') litWindows(g, it, this.t, winCut);
        if (it.fire > 0.3) cut(it.x, it.base + it.h * 0.5, 3.5 + it.w * 0.5, it.fire);
      }
      for (const o of g.objs) if (o.alive && o.fx.v[FIRE]! > 0.3) cut(o.x, o.y, 1.8 + o.radius * 2.5, o.fx.v[FIRE]!);
      for (const z of g.zones) if (z.eff === FIRE) cut(z.x, z.y, z.r * 1.6, 0.9);
      if (g.player.burning) cut(g.player.x, g.player.y, 3, 1);
      // the glowing mushrooms on the wizard's staff light his way
      if (!g.player.dead && !g.vehicle.driving) cut(g.player.x - g.player.facing * 0.26, g.player.y + 0.9, 4.5, 0.95);
      if (g.vehicle.car) cut(g.vehicle.car.x + Math.sign(g.vehicle.car.body.linvel().x || 1) * 3, g.vehicle.car.y, 4, 0.9);
      nc.globalAlpha = 1;
      nc.globalCompositeOperation = 'source-over';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.nightCv, 0, 0, W, H);
    }
    // vignette (cached)
    this.screenXf();
    if (!this.vignette || this.vignette.width !== Math.round(cam.w)) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(cam.w));
      c.height = Math.max(1, Math.round(cam.h));
      const x = c.getContext('2d')!;
      const gr = x.createRadialGradient(c.width / 2, c.height * 0.55, c.height * 0.45, c.width / 2, c.height * 0.55, c.width * 0.75);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(20,10,0,0.28)');
      x.fillStyle = gr;
      x.fillRect(0, 0, c.width, c.height);
      this.vignette = c;
    }
    ctx.drawImage(this.vignette, 0, 0, cam.w, cam.h);
  }

  /** Red skull tokens (rampages) and the '!' over a villager who has a job for you. */
  private drawJobMarks(g: Game): void {
    const ctx = this.ctx, cam = this.cam, t = this.t;
    this.worldXf();
    for (const tk of g.jobs.tokens) {
      if (tk.taken || Math.abs(tk.x - cam.x) > cam.halfW + 2) continue;
      const y = tk.y + Math.sin(t * 3) * 0.1;
      ctx.fillStyle = 'rgba(255,60,60,' + (0.25 + 0.1 * Math.sin(t * 6)) + ')';
      ctx.beginPath();
      ctx.arc(tk.x, y, 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4f1ea';
      ctx.beginPath();
      ctx.arc(tk.x, y + 0.06, 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(tk.x - 0.15, y - 0.3, 0.3, 0.18);
      ctx.fillStyle = '#2b2622';
      ctx.beginPath();
      ctx.arc(tk.x - 0.1, y + 0.08, 0.07, 0, Math.PI * 2);
      ctx.arc(tk.x + 0.1, y + 0.08, 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    const gv = g.jobs.giver;
    if (gv && gv.alive && Math.abs(gv.x - cam.x) < cam.halfW + 2) {
      const y = gv.head.y + 0.8 + Math.sin(t * 5) * 0.08;
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = '#2b2622';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(gv.head.x, y, 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2b2622';
      ctx.fillRect(gv.head.x - 0.04, y - 0.02, 0.08, 0.17);
      ctx.fillRect(gv.head.x - 0.04, y - 0.14, 0.08, 0.07);
    }
  }

  /** A rounded rectangle path (screen space). */
  private rr(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** The dark glass the whole HUD is made of. */
  glass(x: number, y: number, w: number, h: number, r: number, alpha = 0.55): void {
    const ctx = this.ctx;
    this.rr(x, y, w, h, r);
    ctx.fillStyle = 'rgba(22,17,30,' + alpha + ')';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.stroke();
  }

  /**
   * The status card (top left, screen space, no DOM): health, mushroom power, money, what the
   * current tool has left, the chaos meter; under it the current job; the rampage countdown at the
   * bottom.
   */
  private drawGameHud(g: Game, chaos: boolean): void {
    const ctx = this.ctx, cam = this.cam, p = g.player, inv = g.inv;
    this.screenXf();
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const fungal = [...inv.potions].some((i) => POTIONS[i]?.fungal);
    // what the current tool has left
    let left = '';
    if (g.tool === 'weapon' && g.weapons.weapon > 0) left = (WEAPONS[g.weapons.weapon]?.name ?? '') + (inv.infinite ? '' : '  ·  ' + inv.ammo[g.weapons.weapon] + ' ammo');
    else if (g.tool === 'potion') {
      const pd = POTIONS[g.potion];
      if (pd && !pd.fungal) left = pd.name + (inv.infinite ? '' : '  ·  ' + inv.charges[g.potion] + ' / 10');
    } else if (g.tool === 'trap') left = TRAP_NAMES[inv.trapKind] + (inv.infinite ? '' : ' × ' + inv.traps[inv.trapKind]) + '  (tap again: switch)';
    else if (g.tool === 'bomb' && !inv.infinite) left = 'Bombs × ' + inv.bombs;
    else if (g.tool === 'grenade' && !inv.infinite) left = 'Grenades × ' + inv.grenades;
    else if (g.tool === 'spore') left = (POTIONS[g.potion]?.name ?? '') + ' spores' + (inv.infinite ? '' : '  ·  ' + Math.floor(inv.power / 34) + ' throws');
    const W = 178, x0 = 8, y0 = 66, row = 19;
    const rows = 2 + (fungal ? 1 : 0) + (left ? 1 : 0) + (chaos ? 1 : 0);
    this.glass(x0, y0, W, rows * row + 10, 12);
    let y = y0 + 5 + row / 2;
    const bar = (icon: string, f: number, col: string, txt: string): void => {
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(icon, x0 + 14, y + 1);
      const bx = x0 + 27, bw = W - 70;
      this.rr(bx, y - 4, bw, 8, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      if (f > 0.005) {
        this.rr(bx, y - 4, Math.max(8, bw * Math.min(1, f)), 8, 4);
        ctx.fillStyle = col;
        ctx.fill();
      }
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(txt, x0 + W - 8, y + 1);
      y += row;
    };
    const hp = p.dead ? 0 : Math.max(0, p.hp);
    bar('❤', hp / 100, hp > 50 ? '#7bd650' : hp > 25 ? '#ffc93c' : '#ff4d3d', String(Math.ceil(hp)));
    if (fungal) bar('🍄', inv.power / 100, inv.power >= 34 ? '#9be15d' : '#6a8a4a', String(Math.floor(inv.power)));
    // money
    const flash = g.things.moneyFlashT > 0;
    ctx.textAlign = 'left';
    ctx.font = '900 ' + (flash ? 16 : 14) + 'px system-ui, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText('$ ' + g.things.money, x0 + 9, y + 1);
    y += row;
    if (left) {
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,250,240,0.9)';
      let t = left;
      while (t.length > 4 && ctx.measureText(t).width > W - 16) t = t.slice(0, -2);
      if (t !== left) t = t.slice(0, -1) + '…';
      ctx.fillText(t, x0 + 9, y + 1);
      y += row;
    }
    if (chaos) {
      const f = Math.min(1, g.chaos.heat / 100);
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,250,240,0.75)';
      ctx.fillText(g.chaos.label + '  ' + g.chaos.score, x0 + 9, y - 3);
      const bx = x0 + 9, bw = W - 18;
      this.rr(bx, y + 4, bw, 4, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      if (f > 0.01) {
        this.rr(bx, y + 4, Math.max(4, bw * f), 4, 2);
        ctx.fillStyle = f > 0.7 ? '#f2542d' : f > 0.4 ? '#ff8c2a' : '#ffd166';
        ctx.fill();
      }
      y += row;
    }
    const job = g.jobs.active;
    if (job) {
      const txt = 'JOB  ' + Math.min(job.target, g.jobs.progress) + '/' + job.target + '  ' + job.text;
      ctx.font = '800 11px system-ui, sans-serif';
      let t = txt;
      while (t.length > 4 && ctx.measureText(t).width > W + 80) t = t.slice(0, -2);
      if (t !== txt) t = t.slice(0, -1) + '…';
      const tw = ctx.measureText(t).width;
      this.glass(x0, y0 + rows * row + 14, tw + 18, 22, 11, 0.5);
      ctx.fillStyle = '#fff4c2';
      ctx.textAlign = 'left';
      ctx.fillText(t, x0 + 9, y0 + rows * row + 26);
    }
    if (g.jobs.rampageT > 0) {
      const t = 'RAMPAGE  ' + Math.min(20, g.jobs.rampageCount) + '/20   ' + Math.ceil(g.jobs.rampageT) + ' s';
      ctx.font = '900 17px system-ui, sans-serif';
      const tw = ctx.measureText(t).width;
      this.glass(cam.w / 2 - tw / 2 - 14, cam.h - 44, tw + 28, 30, 15, 0.6);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff6b6b';
      ctx.fillText(t, cam.w / 2, cam.h - 29);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  private drawControls(ui: UiState, g: Game): void {
    const ctx = this.ctx, L = ui.layout;
    if (ui.doorPressed > 0) ui.doorPressed -= 1 / 60;
    if (g.canUseDoor()) {
      // the door button: go in / come out
      const pulse = 1 + 0.05 * Math.sin(this.t * 6);
      ctx.fillStyle = ui.doorPressed > 0 ? 'rgba(255,209,102,0.9)' : 'rgba(22,17,30,0.62)';
      ctx.beginPath();
      ctx.arc(L.doorX, L.doorY, L.doorR * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,209,102,' + (0.65 + 0.3 * Math.sin(this.t * 6)).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.stroke();
      const dw = L.doorR * 0.62, dh = L.doorR * 0.95;
      ctx.fillStyle = '#8b5e34';
      ctx.fillRect(L.doorX - dw / 2, L.doorY - dh * 0.62, dw, dh);
      ctx.fillStyle = '#e8c35a';
      ctx.beginPath();
      ctx.arc(L.doorX + dw * 0.28, L.doorY - dh * 0.12, 2.5, 0, Math.PI * 2);
      ctx.fill();
      const label = g.doorLabel();
      ctx.font = '900 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const lw = ctx.measureText(label).width + 12;
      this.rr(L.doorX - lw / 2, L.doorY + L.doorR - 9, lw, 16, 8);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
      ctx.fillStyle = '#2b2622';
      ctx.fillText(label, L.doorX, L.doorY + L.doorR - 1);
    }
    // joystick
    if (ui.joy.active) {
      ctx.fillStyle = 'rgba(22,17,30,0.4)';
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ui.joy.bx, ui.joy.by, L.joyR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#fffaf0';
      const dx = Math.max(-L.joyR, Math.min(L.joyR, ui.joy.x - ui.joy.bx));
      ctx.beginPath();
      ctx.arc(ui.joy.bx + dx, ui.joy.by, L.joyR * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      const cx = L.w * 0.15, cy = L.h * 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, L.joyR * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - L.joyR * 0.45, cy);
      ctx.lineTo(cx - L.joyR * 0.25, cy - 10);
      ctx.moveTo(cx - L.joyR * 0.45, cy);
      ctx.lineTo(cx - L.joyR * 0.25, cy + 10);
      ctx.moveTo(cx + L.joyR * 0.45, cy);
      ctx.lineTo(cx + L.joyR * 0.25, cy - 10);
      ctx.moveTo(cx + L.joyR * 0.45, cy);
      ctx.lineTo(cx + L.joyR * 0.25, cy + 10);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // jump button
    ctx.fillStyle = ui.jumpDown ? 'rgba(255,209,102,0.85)' : 'rgba(22,17,30,0.42)';
    ctx.beginPath();
    ctx.arc(L.jumpX, L.jumpY, L.jumpR * (ui.jumpDown ? 0.92 : 1), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = ui.jumpDown ? '#2b2622' : '#fffaf0';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const r = L.jumpR * 0.38;
    ctx.moveTo(L.jumpX - r, L.jumpY + r * 0.35);
    ctx.lineTo(L.jumpX, L.jumpY - r * 0.55);
    ctx.lineTo(L.jumpX + r, L.jumpY + r * 0.35);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.globalAlpha = 1;
  }

  // helpers for creature/player drawing modules
  xfBody(x: number, y: number, a: number, s = 1): void {
    this.bodyXf(x, y, a, s);
  }
  xfWorld(): void {
    this.worldXf();
  }
  get time(): number {
    return this.t;
  }
}

void POTIONS;
void ACID;
void FUNGUS;
