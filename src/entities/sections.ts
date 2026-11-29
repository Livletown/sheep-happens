/**
 * Streaming the long street: a section's structures, scattered things and people are only created
 * when the wizard comes within LOAD_DIST of it. When he is more than UNLOAD_DIST away, its objects
 * are saved (shape, pose, effects, what they hold...) and their bodies removed; they come back,
 * exactly as they were, when he returns. Nothing is lost, and only a part of the 800 m world
 * costs physics at any time. People are simply sent home (new ones live there next time).
 */
import { SECTIONS, type SectionDef } from '../data/sections';
import { BIG_TOUGH } from './workers';
import { STRUCTURES, type PieceSpec } from './structures';
import { rectPoly, regularPoly } from '../fracture/geometry';
import { EffectState } from '../effects/state';
import { roomAt } from '../core/world';
import { ARENA_W } from '../core/config';
import type { MaterialId } from '../data/materials';
import type { Item } from '../data/items';
import type { Obj, ObjTag, StatueData } from './types';
import type { Game } from '../game';

/**
 * The alive area = the loaded sections (contiguous): only there do things and people exist.
 * Loaded within LOAD_DIST of the wizard, unloaded beyond UNLOAD_DIST (a little more, so walking
 * back and forth at a boundary does not load / unload all the time).
 */
export const LOAD_DIST = 50;
export const UNLOAD_DIST = 80;

export interface SavedObj {
  mat: MaterialId;
  poly: number[];
  x: number; y: number; angle: number;
  tag: ObjTag;
  fx: EffectState;
  statue: StatueData | null;
  holds?: Item;
  releaseOn?: 'elec' | 'fire';
  payload?: number;
  palette: number;
  look?: string;
}

/** An object as it is now (to be removed, then brought back exactly like this). */
export function saveObj(o: Obj): SavedObj {
  const fx = new EffectState();
  fx.copyFrom(o.fx);
  const s = o.fx.scale / o.builtScale;
  const poly: number[] = [];
  for (let k = 0; k < o.poly.length; k++) poly.push(o.poly[k]! * s);
  return { mat: o.mat.id, poly, x: o.x, y: o.y, angle: o.angle, tag: o.tag, fx, statue: o.statue, holds: o.holds, releaseOn: o.releaseOn, payload: o.payload, palette: o.palette, look: o.look };
}

/** Bring a saved object back (asleep, where it was). */
export function restoreObj(g: Game, so: SavedObj): Obj | null {
  const o = g.createObj(so.mat, so.poly, so.x, so.y, so.angle, so.tag, { fx: so.fx, statue: so.statue ?? undefined, structure: true });
  if (!o) return null;
  o.holds = so.holds;
  o.releaseOn = so.releaseOn;
  o.payload = so.payload;
  o.palette = so.palette;
  o.look = so.look;
  if (so.tag === 'truck' || so.tag === 'dozer') o.strengthMul = BIG_TOUGH;
  o.tintKey = -1;
  g.refreshObj(o, true);
  o.body.sleep();
  return o;
}

export class SectionSystem {
  /** sections whose things exist now */
  readonly loaded = new Set<number>();

  /** Is x (in the street) inside the alive area? */
  alive(x: number): boolean {
    return x >= 0 && x <= ARENA_W && this.loaded.has(this.indexAt(x));
  }
  /** The alive area's edges. */
  get aliveX0(): number {
    let a = ARENA_W;
    for (const i of this.loaded) a = Math.min(a, SECTIONS[i]!.x0);
    return a;
  }
  get aliveX1(): number {
    let b = 0;
    for (const i of this.loaded) b = Math.max(b, SECTIONS[i]!.x1);
    return b;
  }
  /** Where someone coming from x (outside) walks into the alive area. */
  aliveEdge(x: number): number {
    const a = this.aliveX0, b = this.aliveX1;
    if (b <= a) return this.g.player.x;
    return x < a ? Math.max(1.5, a + 1.5) : x > b ? Math.min(ARENA_W - 1.5, b - 1.5) : x;
  }

  /** Index of the section at x. */
  indexAt(x: number): number {
    for (let i = 0; i < SECTIONS.length; i++) if (x < SECTIONS[i]!.x1) return i;
    return SECTIONS.length - 1;
  }
  /** sections that have been generated once (afterwards they are restored from `saved`) */
  readonly generated = new Set<number>();
  private saved = new Map<number, SavedObj[]>();
  private checkT = 0;
  loads = 0;
  unloads = 0;

  constructor(private g: Game) {}

  /** Load what is near x at the start (then let the stacks settle once). */
  init(x: number): void {
    this.update(x, true);
    this.g.settle(70);
  }

  /** Every step (cheap: really runs twice a second). */
  step(dt: number): void {
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = 0.5;
    const p = this.g.player;
    if (roomAt(p.x) >= 0) return; // inside a building: the street stays as it is
    this.update(p.x, false);
  }

  /** Make sure the section at x is there (tests, teleports). */
  loadAt(x: number): void {
    const i = SECTIONS.findIndex((s) => x >= s.x0 && x < s.x1);
    if (i >= 0 && !this.loaded.has(i)) this.load(i, false);
  }

  update(x: number, initial: boolean): void {
    SECTIONS.forEach((s, i) => {
      const d = x < s.x0 ? s.x0 - x : x > s.x1 ? x - s.x1 : 0;
      if (d <= LOAD_DIST && !this.loaded.has(i)) this.load(i, initial);
      else if (d > UNLOAD_DIST && this.loaded.has(i)) this.unload(i);
    });
  }

  private load(i: number, initial: boolean): void {
    const g = this.g, sec = SECTIONS[i]!;
    this.loaded.add(i);
    this.loads++;
    if (!this.generated.has(i)) {
      this.generated.add(i);
      if (g.buildsStructures) this.generate(sec, !initial);
      g.creatures.populate(sec);
      return;
    }
    // coming back: everything as it was left
    const list = this.saved.get(i) ?? [];
    g.ensureRoom(list.length + 4);
    for (const so of list) restoreObj(g, so);
    this.saved.delete(i);
    g.creatures.populate(sec);
  }

  /** A section's structures and scattered things, created for the first time. */
  private generate(sec: SectionDef, asleep: boolean): void {
    const g = this.g, t = g.terrain, R = g.rng;
    const specs: PieceSpec[] = [];
    for (const s of t.sites) if (s.cx >= sec.x0 && s.cx < sec.x1) STRUCTURES[s.kind].build(s.cx, s.y, R, specs);
    // single things on flat spots between the structures
    for (let k = 0, tries = 0; k < sec.nScatter && tries < 80; tries++) {
      const x = R.range(sec.x0 + 4, sec.x1 - 4);
      if (x < 14) continue;
      if (Math.abs(t.slopeAt(x - 0.4)) > 0.08 || Math.abs(t.slopeAt(x + 0.4)) > 0.08) continue;
      if (t.sites.some((s) => x > s.x0 - 0.8 && x < s.x1 + 0.8)) continue;
      if (specs.some((p) => Math.abs(p.x - x) < 1.2)) continue;
      const gy = Math.max(t.groundAt(x - 0.4), t.groundAt(x + 0.4), t.groundAt(x));
      const spec = scatterThing(sec.scatter[k % sec.scatter.length]!, x, gy);
      if (spec) specs.push(spec);
      k++;
    }
    for (const p of specs) {
      const o = g.createObj(p.mat, p.poly, p.x, p.y, 0, p.tag, { structure: true });
      if (!o) continue;
      if (p.holds) o.holds = p.holds;
      if (p.releaseOn) o.releaseOn = p.releaseOn;
      if (p.tag === 'truck' || p.tag === 'dozer') o.strengthMul = BIG_TOUGH;
      if (p.payload !== undefined) o.payload = p.payload;
      if (asleep) o.body.sleep();
    }
  }

  /** Far away: save the section's objects and remove their bodies; send its people home. */
  private unload(i: number): void {
    const g = this.g, sec = SECTIONS[i]!;
    this.loaded.delete(i);
    this.unloads++;
    const list: SavedObj[] = [];
    for (const o of g.objs) {
      if (!o.alive || o.heldBy || o.x < sec.x0 || o.x >= sec.x1) continue;
      list.push(saveObj(o));
      o.holds = undefined; // it is saved, not released
      g.removeObj(o);
    }
    this.saved.set(i, list);
    g.compactObjs();
    for (const c of g.creatures.list.slice()) if (c.alive && c.x >= sec.x0 && c.x < sec.x1 && !c.stationed) g.creatures.remove(c);
    g.creatures.list = g.creatures.list.filter((c) => c.alive);
  }
}

/** One scattered thing at x on ground height gy. */
export function scatterThing(kind: string, x: number, gy: number): PieceSpec | null {
  switch (kind) {
    case 'hydrant': return { mat: 'castiron', poly: rectPoly(0.34, 0.72), x, y: gy + 0.37, tag: 'hydrant', payload: 3, holds: { kind: 'potion', i: 3 } };
    case 'bin': return { mat: 'plastic', poly: rectPoly(0.6, 0.9), x, y: gy + 0.46, tag: 'bin' };
    case 'gnome': return { mat: 'stone', poly: rectPoly(0.32, 0.5), x, y: gy + 0.26, tag: 'gnome' };
    case 'crate': return { mat: 'wood', poly: rectPoly(0.75, 0.75), x, y: gy + 0.38, tag: 'crate' };
    case 'melon': return { mat: 'fruit', poly: regularPoly(8, 0.26, 0.21, 0), x, y: gy + 0.22, tag: 'melon' };
    case 'log': return { mat: 'wood', poly: regularPoly(8, 0.42, 0.3, Math.PI / 8), x, y: gy + 0.31, tag: 'log' };
    case 'boulder': return { mat: 'stone', poly: regularPoly(9, 0.6, 0.5, 0.3), x, y: gy + 0.51, tag: 'boulder' };
    case 'hive': return { mat: 'hay', poly: regularPoly(8, 0.38, 0.45, Math.PI / 8), x, y: gy + 0.46, tag: 'hive' };
    case 'gas': return { mat: 'metal', poly: rectPoly(0.42, 1.1), x, y: gy + 0.56, tag: 'gas' };
    case 'fuel': return { mat: 'metal', poly: regularPoly(8, 0.32, 0.45, Math.PI / 8), x, y: gy + 0.46, tag: 'fuel' };
    case 'toilet': return { mat: 'porcelain', poly: rectPoly(0.5, 0.45), x, y: gy + 0.23, tag: 'toilet' };
    case 'atm': return { mat: 'metal', poly: rectPoly(0.8, 1.6), x, y: gy + 0.81, tag: 'atm' };
    case 'ammobox': return { mat: 'metal', poly: rectPoly(0.55, 0.32), x, y: gy + 0.17, tag: 'ammobox' };
    case 'duck': return { mat: 'rubber', poly: regularPoly(8, 0.22, 0.2, 0), x, y: gy + 0.21, tag: 'duck' };
    case 'flamingo': return { mat: 'rubber', poly: rectPoly(0.5, 1.1), x, y: gy + 0.56, tag: 'flamingo' };
    case 'cone': return { mat: 'rubber', poly: [-0.24, -0.3, 0.24, -0.3, 0.06, 0.3, -0.06, 0.3], x, y: gy + 0.31, tag: 'cone' };
    case 'vending': return { mat: 'metal', poly: rectPoly(0.95, 1.85), x, y: gy + 0.93, tag: 'vending' };
    case 'pinata': return { mat: 'paper', poly: regularPoly(7, 0.34, 0.3, 0), x, y: gy + 0.31, tag: 'pinata' };
    case 'extinguisher': return { mat: 'metal', poly: rectPoly(0.3, 0.7), x, y: gy + 0.36, tag: 'extinguisher' };
  }
  return null;
}
