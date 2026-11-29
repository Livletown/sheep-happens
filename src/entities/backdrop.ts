/**
 * The town behind the street (scenery: no physics bodies, but it lives with the world in front):
 * - far: a continuous row of tall buildings that hides the horizon. Some have a door (their
 *   interior is a room, see core/world.ts and entities/rooms.ts);
 * - mid: trees, benches, street lamps, a fountain, an ice-cream cart and hay carts, between the
 *   buildings and the street.
 * At 10 Hz each piece samples what is in front of it (ground cells + things via Game.near):
 * fire and embers set it alight (it burns out, drops embers, passes the fire on), mérule and
 * armillaire rot it, other fungi fruit on it, frost frosts it, water darkens it, acid etches it
 * for good, lightning makes lamps and windows flicker, explosions blow out glass and leaves and
 * crack walls. Trees fall, benches and carts break; buildings never fall down: a burnt or gutted
 * building stays a tall shell, so the horizon stays hidden. Nothing just disappears.
 */
import { Rng } from '../core/rng';
import { ARENA_W, TOWN_W } from '../core/config';
import { MAX_ROOMS } from '../core/world';
import { CRIME } from './police';
import { STRUCTURES } from './structures';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, FX } from '../data/effects';
import { BACK_TUNING, BACK_DECAY, BACK_SPREAD_DIST, BACK_SPREAD_FROM, BACK_SPREAD_RATE, BACK_COOL, TOWN_SPREAD, FARM_SPREAD, FUNGUS_SPREAD_CHANCE, FUNGUS_SPREAD_RATE, type BackKind } from '../data/backdrop';
import { BUILDINGS, ENTERABLE, FILLERS, FARM_BUILDINGS, SECTION_SKYLINE, type BuildingId, type BuildingDef } from '../data/buildings';
import { SECTIONS, sectionAt } from '../data/sections';
import { MERULE, ARMILLAIRE, STRAIN_COUNT } from '../data/fungi';
import { color, P_FLAME, P_SMOKE, P_SPARK, P_SHARD, P_CONFETTI, P_DOT } from '../fx/particles';
import type { Game } from '../game';
import type { Hashed } from './types';

export interface BackItem {
  kind: BackKind;
  layer: 'far' | 'mid';
  /** building type (far layer) */
  bid: BuildingId | null;
  /** interior room index (-1: no door) and where the door is */
  room: number;
  doorX: number;
  x: number;
  w: number;
  h: number;
  /** ground line at its foot */
  base: number;
  seed: number;
  variant: number;
  fire: number;
  burnt: number;
  rot: number;
  shroom: number;
  strain: number;
  frost: number;
  wet: number;
  acid: number;
  etched: number;
  damage: number;
  soot: number;
  elec: number;
  lush: number;
  /** leaves / roof / glass left 0..1 */
  cover: number;
  /** broken windows (bit mask) */
  broken: number;
  /** fall / break animation 0..1 once ruined (mid props only) */
  ruin: number;
  ruined: boolean;
  fallDir: number;
  /** storeys you can go up to (enterable buildings) */
  floors: number;
  /** rolled once when its fire started: will this fire pass to the neighbours? */
  spreads: boolean;
  lit: boolean;
  /** like fire: rolled once when a fungus takes hold of it, does it creep to the neighbours? */
  fungusTaken: boolean;
  /** its burning down was already counted as a crime */
  burntCounted: boolean;
  fungusSpreads: boolean;
}

/** Window grid of a building: columns and floors (the ground floor has the door / shop window). */
export function windowGrid(it: BackItem): { cols: number; rows: number } {
  return { cols: Math.max(2, Math.floor(it.w / 2.2)), rows: Math.max(2, Math.floor((it.h - 3) / 2.4)) };
}
/** Window centre (world) for column c, floor r (r = 0 is the first floor above the street). */
export function windowPos(it: BackItem, c: number, r: number, out: { x: number; y: number }): { x: number; y: number } {
  const { cols } = windowGrid(it);
  out.x = it.x - it.w / 2 + (it.w * (c + 0.5)) / cols;
  out.y = it.base + 3.6 + r * 2.4;
  return out;
}

const blank = (kind: BackKind, layer: 'far' | 'mid', x: number, w: number, h: number, base: number, R: Rng): BackItem => ({
  kind, layer, bid: null, room: -1, doorX: x, x, w, h, base, seed: R.int(0, 1e6), variant: R.int(0, 2),
  fire: 0, burnt: 0, rot: 0, shroom: 0, strain: MERULE, frost: 0, wet: 0, acid: 0, etched: 0, damage: 0, soot: 0, elec: 0,
  lush: 0, cover: 1, broken: 0, ruin: 0, ruined: false, fallDir: R.sign(), spreads: false, lit: false, floors: 0, fungusTaken: false, fungusSpreads: false, burntCounted: false,
});

/** crowded places where fire jumps more easily */
function urbanAt(x: number): boolean {
  const id = sectionAt(x).id;
  return id === 'town' || id === 'harbour' || id === 'suburbs' || id === 'downtown';
}

/** scenery further than this from the wizard is not simulated */
export const ACTIVE_RANGE = 70;

export class Backdrop {
  readonly items: BackItem[] = [];
  /** the enterable buildings (one street door each) */
  readonly doors: BackItem[] = [];
  /** for every room (storey): its building and which storey it is (0 = ground floor) */
  readonly roomBuilding: BackItem[] = [];
  readonly roomFloor: number[] = [];
  private buf: Hashed[] = [];
  private strainSum = new Float32Array(STRAIN_COUNT);
  private pos = { x: 0, y: 0 };
  collapses = 0;
  ignitions = 0;

  constructor(private g: Game, seed: number) {
    const R = new Rng((seed ^ 0x5bd1e995) >>> 0);
    this.buildFar(R);
    this.parkVehicles();
    this.buildMid(R);
  }

  private lowAt(x0: number, x1: number): number {
    const t = this.g.terrain;
    let lo = Infinity;
    for (let x = x0; x <= x1; x += 0.5) lo = Math.min(lo, t.groundAt(Math.max(0, Math.min(ARENA_W, x))));
    return lo;
  }

  /** rock faces and things dug into them (mine, cave, bunker, cliffs) never burn */
  stony(it: BackItem): boolean {
    return !!it.bid && BUILDINGS[it.bid].roof === 'rock';
  }

  private inSite(x: number, pad: number): boolean {
    return this.g.terrain.sites.some((s) => x > s.x0 - pad && x < s.x1 + pad);
  }

  /** The row of buildings: every enterable one exactly once, fillers in between, edge to edge. */
  private buildFar(R: Rng): void {
    const enter = ENTERABLE.slice();
    for (let i = enter.length - 1; i > 0; i--) {
      const j = R.int(0, i);
      [enter[i], enter[j]] = [enter[j]!, enter[i]!];
    }
    const seq: BuildingId[] = enter.slice();
    const nFill = R.int(2, 3);
    for (let k = 0; k < nFill; k++) seq.splice(R.int(1, seq.length - 1), 0, R.pick(FILLERS));
    // the ends of the street are ordinary buildings (their doors would be out of reach)
    seq.unshift(R.pick(FILLERS));
    seq.push(R.pick(FILLERS));
    const widths = seq.map((id) => R.range(BUILDINGS[id].w[0], BUILDINGS[id].w[1]));
    const total = widths.reduce((a, b) => a + b, 0);
    const span = TOWN_W + 8;
    const k = span / total;
    let x = -4;
    seq.forEach((id, i) => {
      const def = BUILDINGS[id];
      const w = widths[i]! * k;
      const h = R.range(def.h[0], def.h[1]);
      const cx = x + w / 2;
      const it = blank('building', 'far', cx, w, h, this.lowAt(x, x + w) - 0.2, R);
      it.bid = id;
      if (def.room) this.addDoor(it, def, x, w);
      this.items.push(it);
      x += w;
    });
    // the farm: a few buildings standing apart
    x = TOWN_W + 6 + R.range(1, 4);
    const farm = SECTIONS.find((sc) => sc.id === 'farm')!;
    while (x < farm.x1 - 4) {
      const id = R.pick(FARM_BUILDINGS);
      const def = BUILDINGS[id];
      const w = R.range(def.w[0], def.w[1]), h = R.range(def.h[0], def.h[1]);
      const it = blank('building', 'far', x + w / 2, w, h, this.lowAt(x, x + w) - 0.2, R);
      it.bid = id;
      this.items.push(it);
      x += w + R.range(5, 11);
    }
    // the new places: their own skyline, each enterable building once
    for (const sec of SECTIONS) {
      const sky = SECTION_SKYLINE[sec.id];
      if (!sky) continue;
      const seq2: BuildingId[] = [R.pick(sky.fill)];
      for (const e of sky.enter) {
        seq2.push(e);
        seq2.push(R.pick(sky.fill));
      }
      let xx = sec.x0 + R.range(0.5, 2);
      let k = 0;
      while (xx < sec.x1 - 3) {
        const id = k < seq2.length ? seq2[k]! : R.pick(sky.fill);
        k++;
        const def = BUILDINGS[id];
        const w = R.range(def.w[0], def.w[1]), h = R.range(def.h[0], def.h[1]);
        if (xx + w > sec.x1 + 2 && !def.room) break;
        const it = blank('building', 'far', xx + w / 2, w, h, this.lowAt(xx, xx + w) - 0.2, R);
        it.bid = id;
        if (def.room) this.addDoor(it, def, xx, w);
        this.items.push(it);
        xx += w + R.range(sky.gap[0], sky.gap[1]);
      }
    }
  }

  /**
   * The fire truck's and the bulldozer's parking spots (in front of their buildings) become
   * structure sites, so they are built first and nothing else is put there.
   */
  private parkVehicles(): void {
    const t = this.g.terrain;
    for (const [bid, kind] of [['firestation', 'firetruck'], ['builders', 'dozerpark']] as const) {
      const it = this.items.find((i) => i.bid === bid);
      if (!it) continue;
      const half = STRUCTURES[kind].width / 2;
      let best = NaN, bestD = 1e9;
      for (let d = 0; d < 90; d++) {
        const cx = it.x + (d % 2 ? 1 : -1) * Math.ceil(d / 2) * 0.5;
        if (cx - half < 10.5 || cx + half > ARENA_W - 1) continue;
        // the whole spot in the building's own place
        const sec = sectionAt(it.x);
        if (cx - half < sec.x0 + 0.5 || cx + half > sec.x1 - 0.5) continue;
        if (t.sites.some((st) => cx + half > st.x0 - 0.5 && cx - half < st.x1 + 0.5)) continue;
        const flat = Math.abs(t.groundAt(cx - half) - t.groundAt(cx + half)) + Math.abs(t.groundAt(cx) - t.groundAt(cx - half));
        if (flat > 0.8) continue;
        if (Math.abs(cx - it.x) < bestD) {
          bestD = Math.abs(cx - it.x);
          best = cx;
        }
        break;
      }
      if (Number.isNaN(best)) continue; // no room in front of it (never on top of something else)
      let gy = -1e9;
      for (let k = -2; k <= 2; k++) gy = Math.max(gy, t.groundAt(best + (k * half) / 2));
      t.sites.push({ kind, x0: best - half, x1: best + half, cx: best, y: gy, raised: false });
    }
    t.sites.sort((a, b) => a.x0 - b.x0);
  }

  private nextRoom = 0;
  /** A building you can go into: its door (off any structure in front) and a room per storey. */
  private addDoor(it: BackItem, def: BuildingDef, x: number, w: number): void {
    const cx = x + w / 2;
    let dx = Math.max(2, Math.min(ARENA_W - 2, cx));
    for (let s = 0; s < 12 && this.inSite(dx, 0.6); s++) dx = cx + (s % 2 ? 1 : -1) * (1 + Math.floor(s / 2)) * 0.8;
    it.doorX = Math.max(x + 1.2, Math.min(x + w - 1.2, dx));
    const floors = def.floors ?? 1;
    if (this.nextRoom + floors > MAX_ROOMS - 1) return; // (never happens with the data as it is)
    it.room = this.nextRoom;
    for (let k = 0; k < floors; k++) {
      this.roomBuilding[this.nextRoom + k] = it;
      this.roomFloor[this.nextRoom + k] = k;
    }
    it.floors = floors;
    this.nextRoom += floors;
    this.doors.push(it);
  }

  /** Trees, benches, lamps, hay carts, one fountain and one ice-cream cart along the street. */
  private buildMid(R: Rng): void {
    const t = this.g.terrain;
    const spots: number[] = [];
    for (let x = 2.5; x < ARENA_W - 2.5; x += R.range(2.6, 5)) {
      // keep the shop doors and their signs clear
      if (this.doors.some((d) => Math.abs(d.doorX - x) < 2.7)) continue;
      spots.push(x);
    }
    const flat = (x: number) => Math.abs(t.groundAt(x - 0.8) - t.groundAt(x + 0.8)) < 0.35;
    // the two special ones first (on flat ground, not right at the start)
    const take = (pred: (x: number) => boolean): number | null => {
      const cands = spots.filter(pred);
      if (cands.length === 0) return null;
      const x = R.pick(cands);
      spots.splice(spots.indexOf(x), 1);
      return x;
    };
    const fx = take((x) => x > 12 && x < 55 && flat(x)) ?? take((x) => x < TOWN_W);
    const ix = take((x) => x > 45 && x < TOWN_W - 3 && flat(x)) ?? take((x) => x < TOWN_W);
    if (fx !== null) this.items.push(blank('fountain', 'mid', fx, 2.6, 2.2, t.groundAt(fx), R));
    if (ix !== null) this.items.push(blank('icecart', 'mid', ix, 2.2, 2.4, t.groundAt(ix), R));
    for (const x of spots) {
      const r = R.next();
      // the town: trees, lamps, benches; the farm: trees, haystacks, scarecrows, fences, hay carts
      const sid = sectionAt(x).id;
      const kind: BackKind =
        sid === 'town' ? (r < 0.4 ? 'tree' : r < 0.7 ? 'lamp' : 'bench')
        : sid === 'farm' ? (r < 0.35 ? 'tree' : r < 0.55 ? 'haystack' : r < 0.68 ? 'scarecrow' : r < 0.86 ? 'fence' : 'haycart')
        : sid === 'forest' ? (r < 0.85 ? 'tree' : 'bench')
        : sid === 'mine' ? (r < 0.3 ? 'lamp' : r < 0.6 ? 'fence' : r < 0.8 ? 'tree' : 'haycart')
        : sid === 'harbour' ? (r < 0.4 ? 'lamp' : r < 0.6 ? 'bench' : 'fence')
        : sid === 'suburbs' ? (r < 0.4 ? 'tree' : r < 0.55 ? 'bench' : r < 0.8 ? 'lamp' : 'fence')
        : (r < 0.45 ? 'lamp' : r < 0.7 ? 'tree' : 'bench');
      const size: Record<string, [number, number]> = { tree: [2.6, R.range(4.5, 6.5)], lamp: [0.6, 3.4], bench: [1.8, 0.9], haycart: [2.4, 1.8], haystack: [2.4, 2], scarecrow: [1.2, 2.2], fence: [3, 1] };
      const [w, h] = size[kind]!;
      this.items.push(blank(kind, 'mid', x, w, h, t.groundAt(x), R));
    }
    // draw order: far first, then mid
    this.items.sort((a, b) => (a.layer === b.layer ? a.x - b.x : a.layer === 'far' ? -1 : 1));
  }

  /** First piece of scenery of this kind (fountain, ice-cream cart...). */
  find(kind: BackKind): BackItem | null {
    return this.items.find((i) => i.kind === kind) ?? null;
  }

  /** An explosion at (x, y): glass, leaves and walls suffer in proportion. */
  blast(x: number, y: number, radius: number, power: number): void {
    const g = this.g, R = g.rng, p = this.pos;
    for (const it of this.items) {
      const d = Math.max(0, Math.abs(it.x - x) - it.w / 2);
      const reach = radius * (it.layer === 'far' ? 1.2 : 1.6);
      if (d > reach || y > it.base + it.h + radius) continue;
      const f = (1 - d / reach) * Math.min(1.5, power);
      const tu = BACK_TUNING[it.kind];
      it.damage = Math.min(1.2, it.damage + f * tu.blastDamage);
      const lost = Math.min(it.cover, f * tu.blastStrip);
      it.cover -= lost;
      it.soot = Math.min(1, it.soot + f * 0.3);
      // a blast can light a tree or a cart; a building only warms up (it takes a real blaze)
      if (f > 0.5 && tu.burnTime > 0 && g.blastFire) it.fire = it.layer === 'far' ? Math.min(tu.igniteAt * 0.9, it.fire + f * 0.08) : Math.max(it.fire, f * 0.35);
      if (it.layer === 'far') {
        // the windows facing the blast blow out (glass lands in the street)
        const { cols, rows } = windowGrid(it);
        for (let r = 0; r < Math.min(rows, 3); r++) for (let c = 0; c < cols; c++) {
          const bit = 1 << (r * cols + c);
          if (it.broken & bit || r * cols + c > 30) continue;
          windowPos(it, c, r, p);
          const wd = Math.hypot(p.x - x, p.y - y);
          if (wd > radius * 1.8 || !R.chance(Math.min(1, f * 0.45 * (1 - wd / (radius * 1.8))))) continue;
          it.broken |= bit;
          for (let i = 0; i < 3; i++) g.particles.emit(P_SHARD, p.x, p.y, R.range(-2, 2), R.range(0, 3), R.range(0.8, 1.4), 0.06, color('#d7f4fa'), -18, 0.3, i, R.range(-10, 10));
        }
      } else if (it.kind === 'tree' && lost > 0.03) {
        for (let i = 0; i < Math.min(16, lost * 30); i++) g.particles.emit(P_CONFETTI, it.x + R.range(-it.w, it.w) * 0.4, it.base + it.h * 0.75, R.range(-3, 3), R.range(0, 3), R.range(1.2, 2.2), 0.07, color(R.chance(0.5) ? '#5f9e3a' : '#7cb84d'), -3, 1.5, i, R.range(-8, 8));
      } else if (it.kind === 'lamp' && f > 0.3 && it.cover > 0) {
        for (let i = 0; i < 4; i++) g.particles.emit(P_SHARD, it.x, it.base + it.h, R.range(-2, 2), R.range(0, 3), 1, 0.05, color('#fff4b0'), -18, 0.3, i, R.range(-10, 10));
      }
      if (it.damage >= 1 && tu.canRuin) this.ruin(it);
    }
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, gr = g.ground;
    const cam = g.player.x;
    for (let idx = 0; idx < this.items.length; idx++) {
      const it = this.items[idx]!;
      // only the scenery near the wizard lives; the rest of the 800 m waits (nothing happens there)
      if (Math.abs(it.x - cam) > ACTIVE_RANGE + it.w / 2) continue;
      const tu = BACK_TUNING[it.kind];
      // ---- sample what is in front of it
      let heat = 0, frostIn = 0, wetIn = 0, acidIn = 0, elecIn = 0, smoke = 0;
      const ss = this.strainSum;
      ss.fill(0);
      const half = Math.min(it.w / 2, 4);
      const i0 = gr.cell(it.x - half), i1 = gr.cell(it.x + half);
      const nCells = i1 - i0 + 1;
      for (let i = i0; i <= i1; i++) {
        heat += gr.ember[i]! * 0.8;
        frostIn += gr.ice[i]!;
        wetIn += gr.wet[i]!;
        acidIn += gr.acid[i]!;
        const m = gr.myc[i]!;
        if (m > 0.1) ss[gr.mycStrain[i]!] = ss[gr.mycStrain[i]!]! + m;
        it.lush += (gr.lush[i]! - it.lush) * 0.02 * dt;
      }
      heat /= nCells; frostIn /= nCells; wetIn /= nCells; acidIn /= nCells;
      for (let s = 0; s < STRAIN_COUNT; s++) ss[s] = ss[s]! / nCells;
      this.buf.length = 0;
      g.near(it.x, it.base + 1, half + 1.5, this.buf);
      for (const h of this.buf) {
        if (Math.abs(h.x - it.x) > half + 1.2) continue;
        const v = h.fx.v;
        if (v[FIRE]! >= FX.fire.burningAt) {
          heat += v[FIRE]! * 0.5;
          smoke += 1;
        }
        if (v[FUNGUS]! > 0.3) ss[h.fx.strain] = ss[h.fx.strain]! + v[FUNGUS]! * 0.4;
        frostIn += v[FROZEN]! * 0.3;
        wetIn += v[WET]! * 0.2;
        acidIn += v[ACID]! * 0.3;
      }
      // lightning: only real bolts (lightning potion clouds) make the lights flicker, never a
      // police taser hitting something in front
      for (const z of g.zones) if (z.eff === ELEC && Math.abs(z.x - it.x) < half + z.r) elecIn = 1;
      // ---- fire
      if (tu.burnTime > 0 && it.burnt < 1 && !this.stony(it)) {
        if (it.fire < tu.igniteAt) it.fire = Math.max(0, it.fire + (heat * tu.heatGain - BACK_COOL - it.wet * 0.3 - it.frost * 0.3) * dt);
        else {
          if (!it.lit) {
            // it just caught fire: decide once whether this fire will spread
            it.lit = true;
            it.spreads = g.rng.chance(tu.spreadChance * (urbanAt(it.x) ? TOWN_SPREAD : FARM_SPREAD));
            if (it.layer === 'far') g.crime(CRIME.buildingFire, it.x);
            this.ignitions++;
          }
          it.fire = Math.min(1, it.fire + (0.08 - it.wet * 0.6 - it.frost * 0.4) * dt);
          it.burnt = Math.min(1, it.burnt + (it.fire * dt) / tu.burnTime);
          it.soot = Math.min(1, it.soot + it.fire * 0.05 * dt);
          if (it.kind === 'tree') it.cover = Math.max(0, it.cover - (it.fire * dt * 1.6) / tu.burnTime);
        }
      } else it.fire = Math.max(0, it.fire - BACK_DECAY.fireOut * dt);
      if (it.fire > 0.3) {
        // embers fall in front; a big fire slowly passes to the neighbours
        if (g.rng.chance(0.06 * it.fire)) gr.add('ember', it.x - half * 0.8, it.x + half * 0.8, 0.03 * it.fire);
        if (it.fire > BACK_SPREAD_FROM && it.spreads) {
          for (const o of this.items) {
            if (o === it || o.burnt >= 1 || BACK_TUNING[o.kind].burnTime <= 0) continue;
            if (Math.abs(o.x - it.x) - (o.w + it.w) / 2 > BACK_SPREAD_DIST) continue;
            o.fire = Math.min(1, o.fire + (BACK_SPREAD_RATE + BACK_COOL) * it.fire * dt);
          }
        }
        if (Math.abs(it.x - cam) < 22) this.flames(it);
      }
      if (it.burnt >= 1 && !it.ruined && tu.canRuin) this.ruin(it);
      if (it.burnt >= 1 && it.layer === 'far' && !it.burntCounted) {
        it.burntCounted = true;
        g.crime(CRIME.buildingBurnt, it.x);
      }
      if (smoke > 0) it.soot = Math.min(1, it.soot + smoke * 0.004 * dt);
      // ---- fungi
      const rotIn = ss[MERULE]! + ss[ARMILLAIRE]!;
      let best = it.strain, bv = 0;
      for (let s = 0; s < STRAIN_COUNT; s++) if (ss[s]! > bv) {
        bv = ss[s]!;
        best = s;
      }
      if (bv > 0.15) {
        it.strain = best;
        it.shroom = Math.min(1, it.shroom + bv * tu.shroomGain * dt);
      }
      if (rotIn > 0.1 && it.burnt < 1) {
        it.rot = Math.min(1, it.rot + rotIn * tu.rotGain * dt * (1 + it.wet));
        if (it.rot >= 1 && !it.ruined && tu.canRuin) this.ruin(it);
      }
      // a fungus that took hold rolls once (like a fire) whether it will creep to the neighbours
      if (!it.fungusTaken && (it.rot > 0.5 || it.shroom > 0.5)) {
        it.fungusTaken = true;
        it.fungusSpreads = g.rng.chance(FUNGUS_SPREAD_CHANCE * (urbanAt(it.x) ? TOWN_SPREAD : FARM_SPREAD));
      }
      if (it.fungusSpreads) {
        const rots = it.strain === MERULE || it.strain === ARMILLAIRE;
        for (const o of this.items) {
          if (o === it || Math.abs(o.x - it.x) - (o.w + it.w) / 2 > BACK_SPREAD_DIST) continue;
          if (rots && it.rot > 0.5) {
            o.rot = Math.min(1, o.rot + FUNGUS_SPREAD_RATE * dt);
            if (o.rot >= 1 && !o.ruined && BACK_TUNING[o.kind].canRuin) this.ruin(o);
          }
          if (it.shroom > 0.5) {
            o.shroom = Math.min(1, o.shroom + FUNGUS_SPREAD_RATE * dt);
            o.strain = it.strain;
          }
        }
      }
      // ---- passing states
      it.frost = clamp01(it.frost + (frostIn * tu.frostGain - BACK_DECAY.frost - it.fire * 0.5) * dt);
      if (it.kind === 'icecart') {
        it.frost = Math.max(it.frost, it.fire > 0.3 ? 0 : 0.6);
        // heat it up or smash it: no more ice cream (the frost potion lives in the farm's freezer now)
        if (!it.ruined && (it.fire > 0.3 || it.damage > 0.3)) {
          it.ruined = true;
          g.things.coins(it.x, g.terrain.groundAt(it.x) + 1, 6);
        }
      }
      it.wet = clamp01(it.wet + (wetIn * tu.wetGain - BACK_DECAY.wet - it.fire * 0.2) * dt);
      it.acid = clamp01(it.acid + (acidIn * tu.acidGain - BACK_DECAY.acid) * dt);
      it.etched = Math.min(1, it.etched + it.acid * 0.08 * dt);
      it.elec = elecIn > 0 ? 1 : Math.max(0, it.elec - BACK_DECAY.elec * dt);
      if (it.elec > 0.5 && (it.kind === 'tree' || it.kind === 'haycart') && g.rng.chance(0.05)) it.fire = Math.max(it.fire, 0.35); // struck
      if (it.elec > 0.5 && it.kind === 'lamp' && it.cover > 0 && g.rng.chance(0.08)) {
        // the bulb pops
        it.cover = 0;
        for (let i = 0; i < 5; i++) g.particles.emit(P_SPARK, it.x, it.base + it.h, g.rng.range(-2, 2), g.rng.range(-1, 3), 0.4, 0.04, color('#fff27a'), -6, 1);
        g.sound('zap', it.x, 0.5);
      }
      it.soot = Math.max(0, it.soot - BACK_DECAY.soot * dt);
      if (it.ruined && it.ruin < 1) it.ruin = Math.min(1, it.ruin + dt * 0.8);
    }
  }

  private flames(it: BackItem): void {
    const g = this.g, R = g.rng, P = g.particles, p = this.pos;
    let fx = it.x + R.range(-it.w, it.w) * 0.35, fy = it.base + it.h * 0.7;
    if (it.layer === 'far') {
      // fire comes out of the windows
      const { cols, rows } = windowGrid(it);
      windowPos(it, R.int(0, cols - 1), R.int(0, Math.min(rows - 1, Math.floor(it.fire * rows + it.burnt * rows))), p);
      fx = p.x;
      fy = p.y;
    } else if (it.kind === 'bench' || it.kind === 'haycart' || it.kind === 'icecart') fy = it.base + it.h * 0.6;
    if (R.chance(0.8)) P.emit(P_FLAME, fx, fy, R.range(-0.4, 0.4), R.range(1.5, 3), R.range(0.3, 0.6), R.range(0.2, 0.4) * (0.5 + it.fire), color(R.chance(0.5) ? '#ffd166' : '#ff8c2a'), 2, 2);
    if (R.chance(0.6)) P.emit(P_SMOKE, fx, fy + 0.8, R.range(-0.3, 0.3), R.range(1, 2), R.range(1.5, 2.5), R.range(0.4, 0.8), color('#5a5452'), 0.4, 0.8);
    if (R.chance(0.3)) P.emit(P_SPARK, fx, fy, R.range(-1, 1), R.range(2, 4), 0.6, 0.04, color('#ffb347'), 1, 1);
  }

  /** A tree falls, a bench / cart breaks, a lamp bends: what is left goes onto the ground in front. */
  ruin(it: BackItem): void {
    if (it.ruined || !BACK_TUNING[it.kind].canRuin) return;
    const g = this.g, R = g.rng;
    it.ruined = true;
    this.collapses++;
    const x0 = it.x - it.w * 0.5, x1 = it.x + it.w * 0.5;
    if (it.kind === 'tree') {
      const fx0 = it.fallDir > 0 ? it.x : it.x - it.h * 0.8, fx1 = it.fallDir > 0 ? it.x + it.h * 0.8 : it.x;
      if (it.burnt > 0.6) g.ground.add('ash', fx0, fx1, 0.2);
      else {
        for (let i = 0; i < 6; i++) g.ground.deposit(R.range(fx0, fx1), color('#6b4a2e'), 0);
        g.ground.add('lush', fx0, fx1, 0.15);
      }
    } else if (it.burnt > 0.6) g.ground.add('ash', x0, x1, 0.15);
    else for (let i = 0; i < 3; i++) g.ground.deposit(R.range(x0, x1), color(it.kind === 'lamp' ? '#3b3f45' : it.kind === 'haycart' ? '#dcb840' : '#8b5e34'), 0);
    for (let i = 0; i < 8; i++) g.particles.emit(P_DOT, it.x + R.range(-it.w, it.w) * 0.5, it.base + R.range(0, 1.2), R.range(-2, 2), R.range(0.5, 2), R.range(0.5, 1), 0.07, color('#b8a58a'), -8, 1);
    if (Math.abs(it.x - g.player.x) < 25) {
      g.sound(it.kind === 'lamp' ? 'clang' : 'crumble', it.x, 0.9);
      if (it.kind === 'tree') {
        g.shake.add(0.15);
        g.popups.add('TIMBER!', it.x, it.base + it.h + 0.5, '#f4e6d2', 1, 1.2, 'back-' + it.seed);
      }
    }
    g.chaos.add(it.kind === 'tree' ? 6 : 3);
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
