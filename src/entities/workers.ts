/**
 * The town's workers, each from his own building (no more of them once it is destroyed, except
 * the builder, who rebuilds his own yard first):
 * - firefighters (fire station): walk to the fires near the wizard and hose them down, bit by bit;
 *   their fire truck is parked at the station (a firefighter carries the keys);
 * - pest control (suburbs): when the mushrooms get out of hand, they spray fungicide;
 * - the builder (builders' yard, at the mine): slowly repairs damaged / burnt buildings, in order of
 *   priority (his yard, the fire station, pest control, the police station, the town hall, the
 *   rest); a repaired building gets its people back. His bulldozer waits at the yard;
 * - the undertaker (funeral home): slowly takes away the bodies, if no fire or mushroom is near.
 */
import { rectPoly } from '../fracture/geometry';
import { roomAt, sameRegion } from '../core/world';
import { FIRE, FUNGUS, FX } from '../data/effects';
import { color, P_SPARK, P_SPORE, P_DOT } from '../fx/particles';
import type { BackItem } from './backdrop';
import type { BuildingId } from '../data/buildings';
import type { Creature, CreatureType, Obj } from './types';
import type { Game } from '../game';

/** where each worker comes from */
export const HOMES: Record<'firefighter' | 'exterminator' | 'builder' | 'undertaker', BuildingId> = {
  firefighter: 'firestation', exterminator: 'pestcontrol', builder: 'builders', undertaker: 'funeral',
};
/** who the builder repairs first */
export const REPAIR_ORDER: readonly BuildingId[] = ['builders', 'firestation', 'pestcontrol', 'police', 'townhall'];
/** how far around the wizard the workers look for work (m) */
export const WORK_R = 45;
/** how many of each at once */
export const MAX_FIREFIGHTERS = 3;
export const MAX_EXTERMINATORS = 2;
/** mushroomy things near the wizard before pest control comes */
export const PEST_AT = 8;
/** repair per second (burnt / damage / rot); his own yard goes at half speed */
export const REPAIR_RATE = 1 / 180;
/** the fire truck and the bulldozer (m) */
export const TRUCK_W = 6.4, TRUCK_H = 2.0;
export const DOZER_W = 4.4, DOZER_H = 2.3;
/** the truck and the bulldozer are built to last (a blast that would wreck a car only dents them) */
export const BIG_TOUGH = 4;
/** the undertaker's work on one body (s) */
export const BURY_T = 5;

export class Workers {
  repairs = 0;
  buried = 0;
  sprays = 0;
  private spawnT = 3;
  private placed = { truck: false, dozer: false };
  target: BackItem | null = null;
  private digT = new Map<number, number>();
  private dt = 0.1;

  constructor(private g: Game) {}

  home(type: keyof typeof HOMES): BackItem | undefined {
    return this.g.backdrop.items.find((it) => it.bid === HOMES[type]);
  }
  static destroyed(it: BackItem | undefined): boolean {
    return !it || it.burnt >= 0.95 || it.damage >= 0.95;
  }
  private count(t: CreatureType): number {
    let n = 0;
    for (const c of this.g.creatures.list) if (c.alive && !c.dead && c.type === t) n++;
    return n;
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g;
    this.placeVehicles();
    this.repair(dt);
    if (!g.creatures.civiliansEnabled) return;
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    this.spawnT = 4;
    const p = g.player;
    if (roomAt(p.x) >= 0 || g.dynamicCount + 6 > g.quality.q.bodyCap - 15) return;
    // each trade answers its own call (one more of each at most every few seconds)
    if (this.fireTarget(p.x) && this.count('firefighter') < MAX_FIREFIGHTERS && !Workers.destroyed(this.home('firefighter'))) this.call('firefighter', 'FIRE BRIGADE!');
    if (this.fungusCount(p.x) >= PEST_AT && this.count('exterminator') < MAX_EXTERMINATORS && !Workers.destroyed(this.home('exterminator'))) this.call('exterminator', 'PEST CONTROL!');
    if (this.corpseTarget(p.x) && this.count('undertaker') < 1 && !Workers.destroyed(this.home('undertaker'))) this.call('undertaker', 'The undertaker...');
    if (this.target && Math.abs(this.target.x - p.x) < WORK_R && this.count('builder') < 1) this.call('builder', '', this.target.x + 1.5);
  }

  /** A worker walks out of his building (or arrives from off screen when it is far). */
  private call(type: keyof typeof HOMES, line: string, at?: number): void {
    const g = this.g, p = g.player, h = this.home(type);
    let x: number;
    if (at !== undefined) x = at;
    else if (h && Math.abs(h.x - p.x) < 50) x = h.doorX || h.x;
    else x = Math.max(2, Math.min(g.terrain.heights.length > 0 ? 798 : 798, p.x + (g.rng.chance(0.5) ? -1 : 1) * g.rng.range(21, 25)));
    const c = g.creatures.spawn(type, x, 0);
    if (!c) return;
    c.enteringFrom = 0;
    if (line) g.popups.add(line, c.x, c.y + 1.4, '#fff4c2', 0.7, 1.2);
  }

  /** The nearest fire around x (a burning thing, person, building or tree, or burning ground). */
  fireTarget(x: number): { x: number } | null {
    const g = this.g;
    let best: { x: number } | null = null, bd = WORK_R;
    for (const o of g.objs) {
      if (!o.alive || o.fx.v[FIRE]! < FX.fire.burningAt || o.tag === 'bbq') continue;
      const d = Math.abs(o.x - x);
      if (d < bd && sameRegion(o.x, x)) {
        bd = d;
        best = o;
      }
    }
    for (const it of g.backdrop.items) {
      if (it.fire < 0.3) continue;
      const d = Math.abs(it.x - x);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    return best;
  }
  private fungusCount(x: number): number {
    const g = this.g;
    let n = 0;
    for (const o of g.objs) if (o.alive && Math.abs(o.x - x) < WORK_R && (o.fx.v[FUNGUS]! > 0.5 || o.tag === 'mushroom')) n++;
    for (const it of g.backdrop.items) if (Math.abs(it.x - x) < WORK_R && (it.rot > 0.5 || it.shroom > 0.5)) n += 2;
    return n;
  }
  private fungusTarget(x: number): { x: number } | null {
    const g = this.g;
    let best: { x: number } | null = null, bd = WORK_R;
    for (const o of g.objs) {
      if (!o.alive || !(o.fx.v[FUNGUS]! > 0.4 || o.tag === 'mushroom')) continue;
      const d = Math.abs(o.x - x);
      if (d < bd && sameRegion(o.x, x)) {
        bd = d;
        best = o;
      }
    }
    for (const it of g.backdrop.items) {
      if (!(it.rot > 0.4 || it.shroom > 0.4)) continue;
      const d = Math.abs(it.x - x);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    return best;
  }
  /** A body that can be taken away: no fire on or near it, no mushrooms on it. */
  corpseTarget(x: number): Obj | null {
    const g = this.g;
    let best: Obj | null = null, bd = WORK_R;
    for (const o of g.objs) {
      if (!o.alive || !o.statue || o.statue.kind !== 'corpse' || o.fx.v[FIRE]! > 0.05 || o.fx.v[FUNGUS]! > 0.1 || o.heldBy) continue;
      const d = Math.abs(o.x - x);
      if (d >= bd || !sameRegion(o.x, x)) continue;
      if (this.fireTarget(o.x) && Math.abs(this.fireTarget(o.x)!.x - o.x) < 8) continue;
      bd = d;
      best = o;
    }
    return best;
  }

  /** Walk towards x; true when there. */
  private walk(c: Creature, x: number, near: number): boolean {
    const d = x - c.x;
    c.state = 'wander';
    c.enteringFrom = 0;
    if (Math.abs(d) < near) {
      c.dir = 0;
      if (Math.sign(d) !== c.facing && Math.abs(d) > 0.2) this.g.creatures.turn(c);
      return true;
    }
    c.dir = Math.sign(d);
    if (c.dir !== c.facing && this.g.time - c.lastTurn > 0.5) this.g.creatures.turn(c);
    // blocked by something (a vending machine, a car...): climb over it
    const vx = c.torso.body.linvel().x;
    if (Math.abs(vx) < 0.25) c.blockedT += this.dt;
    else c.blockedT = 0;
    if (c.blockedT > 1.5) {
      c.blockedT = 0;
      const nx = c.x + c.dir * 2.2;
      if (sameRegion(nx, c.x)) this.g.creatures.teleport(c, nx);
    }
    return false;
  }
  /** Nothing to do: walk off and go home (removed once well away from the wizard). */
  private leave(c: Creature): void {
    const g = this.g;
    c.state = 'wander';
    c.dir = c.x < g.player.x ? -1 : 1;
    if (Math.abs(c.x - g.player.x) > 26) g.creatures.remove(c);
  }

  /** The workers' brains. Returns true when it handled the creature. */
  brain(c: Creature, dt: number): boolean {
    const g = this.g, R = g.rng;
    this.dt = dt;
    if (c.sprayCd > 0) c.sprayCd -= dt;
    // their building is gone: no more work for them (only the builder carries on, rebuilding his own yard first)
    if (c.type !== 'builder' && c.type in HOMES && Workers.destroyed(this.home(c.type as keyof typeof HOMES))) {
      this.leave(c);
      return true;
    }
    if (c.type === 'firefighter') {
      if (c.state === 'flee') c.state = 'wander';
      const t = this.fireTarget(c.x);
      if (!t) {
        this.leave(c);
        return true;
      }
      if (this.walk(c, t.x, 5) && c.sprayCd <= 0) {
        // the same hose as the heavy police squad's extinguishers
        g.creatures.spray(c);
        this.sprays++;
        if (R.chance(0.2)) g.popups.add(R.pick(['Hose it down!', 'Stand back!', 'Water!', 'Who did this?!']), c.x, c.y + 1.4, '#fff4c2', 0.6, 1);
      }
      return true;
    }
    if (c.type === 'exterminator') {
      const t = this.fungusTarget(c.x);
      if (!t) {
        this.leave(c);
        return true;
      }
      if (this.walk(c, t.x, 2) && c.sprayCd <= 0) {
        c.sprayCd = 1.5;
        this.fungicide(c, t.x);
      }
      return true;
    }
    if (c.type === 'undertaker') {
      const t = this.corpseTarget(c.x);
      if (!t) {
        this.leave(c);
        return true;
      }
      if (this.walk(c, t.x, 1.2)) {
        const d = (this.digT.get(t.id) ?? 0) + dt;
        this.digT.set(t.id, d);
        if (R.chance(0.1)) g.particles.emit(P_DOT, t.x, t.y, R.range(-1, 1), R.range(1, 2), 0.6, 0.06, color('#6b5a44'), -10, 0.3);
        if (d >= BURY_T) {
          this.digT.delete(t.id);
          g.removeObj(t);
          this.buried++;
          g.popups.add('R.I.P.', t.x, t.y + 1.2, '#c8c8d0', 0.8, 1.6);
          g.sound('soft', t.x, 0.6);
        }
      }
      return true;
    }
    if (c.type === 'builder') {
      const t = this.target;
      if (!t || Math.abs(t.x - c.x) > WORK_R + 10) {
        this.leave(c);
        return true;
      }
      if (this.walk(c, t.x + 1.5, 1.5) && R.chance(0.15)) {
        // hammering
        g.particles.emit(P_SPARK, c.x + c.facing * 0.5, c.y + 0.4, R.range(-1, 1), R.range(1, 2), 0.3, 0.04, color('#ffd166'), -8, 0.5);
        if (R.chance(0.3)) g.sound('hammer', c.x, 0.3);
      }
      return true;
    }
    return false;
  }

  /** Fungicide: mushrooms and mycelium around x die back. */
  private fungicide(c: Creature, x: number): void {
    const g = this.g, R = g.rng;
    for (const o of g.objs) {
      if (!o.alive || Math.abs(o.x - x) > 2.5 || !sameRegion(o.x, x)) continue;
      if (o.tag === 'mushroom') {
        g.removeObj(o);
        continue;
      }
      o.fx.v[FUNGUS] = Math.max(0, o.fx.v[FUNGUS]! - 0.5);
    }
    for (const k of g.creatures.list) if (k.alive && Math.abs(k.x - x) < 2.5) k.fx.v[FUNGUS] = Math.max(0, k.fx.v[FUNGUS]! - 0.5);
    for (const it of g.backdrop.items) {
      if (Math.abs(it.x - x) > 3) continue;
      it.rot = Math.max(0, it.rot - 0.2);
      it.shroom = Math.max(0, it.shroom - 0.2);
    }
    const gr = g.ground;
    for (let xx = x - 2.5; xx <= x + 2.5; xx += 0.25) gr.myc[gr.cell(xx)] = 0;
    for (let k = 0; k < 14; k++) g.particles.emit(P_SPORE, c.x + c.facing * 0.5, c.y + 0.3, (x - c.x) * R.range(0.8, 1.4) + R.range(-1, 1), R.range(0.5, 2), 0.9, 0.12, color('#c8e6c9'), 0.2, 0.5);
    g.sound('sizzle', x, 0.4);
    this.sprays++;
  }

  /** The builder's slow work, wherever the building is (the street does not need to be loaded). */
  private repair(dt: number): void {
    const g = this.g;
    const needs = (it: BackItem): boolean => it.layer === 'far' && (it.burnt > 0.02 || it.damage > 0.02 || it.rot > 0.3);
    if (!this.target || !needs(this.target)) {
      if (this.target) this.finished(this.target);
      this.target = null;
      const far = g.backdrop.items.filter(needs);
      for (const id of REPAIR_ORDER) {
        const it = far.find((b) => b.bid === id);
        if (it) {
          this.target = it;
          break;
        }
      }
      if (!this.target) this.target = far[0] ?? null;
      if (!this.target) return;
    }
    const t = this.target;
    // nobody repairs a building that is still burning
    if (t.fire > 0.1) return;
    const k = REPAIR_RATE * dt * (t.bid === 'builders' ? 0.5 : 1);
    t.burnt = Math.max(0, t.burnt - k);
    t.damage = Math.max(0, t.damage - k);
    t.rot = Math.max(0, t.rot - k * 2);
    t.shroom = Math.max(0, t.shroom - k * 2);
    t.soot = Math.max(0, t.soot - k);
    t.etched = Math.max(0, t.etched - k);
    if (t.broken) t.broken = 0;
  }

  /** A building is as good as new: its people come back. */
  private finished(it: BackItem): void {
    const g = this.g;
    this.repairs++;
    it.burnt = it.damage = it.rot = it.shroom = it.soot = it.etched = 0;
    it.lit = false;
    it.spreads = false;
    it.burntCounted = false;
    g.rooms.repopulate(it);
    if (Math.abs(it.x - g.player.x) < 40) g.popups.add('REBUILT!', it.x, it.base + it.h * 0.6, '#ffd166', 1.1, 2);
  }

  /** The fire truck at the station, the bulldozer at the builders' yard (once their street exists). */
  private placeVehicles(): void {
    const g = this.g;
    if (!g.buildsStructures) return; // (bare test worlds)
    for (const k of ['truck', 'dozer'] as const) {
      if (this.placed[k]) continue;
      const h = this.home(k === 'truck' ? 'firefighter' : 'builder');
      if (!h) {
        this.placed[k] = true;
        continue;
      }
      if (!g.sections.loaded.has(g.sections.indexAt(h.x))) continue;
      // a free stretch of street near the building (never parked on top of something)
      const half = (k === 'truck' ? TRUCK_W : DOZER_W) / 2 + 0.4;
      let x = NaN;
      for (let d = 0; d < 80; d++) {
        const cx = h.x + (d % 2 ? 1 : -1) * Math.ceil(d / 2) * 0.75;
        if (cx < half + 2 || g.sections.indexAt(cx) !== g.sections.indexAt(h.x)) continue;
        const clear = !g.objs.some((o) => o.alive && Math.abs(o.x - cx) < half + o.radius + 1) && !g.terrain.sites.some((st) => cx + half > st.x0 - 0.3 && cx - half < st.x1 + 0.3);
        if (clear) {
          x = cx;
          break;
        }
      }
      // no room at all: try again later (never parked on top of something)
      if (Number.isNaN(x)) continue;
      this.placed[k] = true;
      // people standing there step aside first
      for (const c of g.creatures.list) {
        if (!c.alive || Math.abs(c.x - x) > half + 0.6 || !sameRegion(c.x, x)) continue;
        g.creatures.teleport(c, x + (c.x < x ? -1 : 1) * (half + 1));
      }
      // resting on the highest ground under it (never sunk into a slope)
      let gy = -1e9;
      for (let k = -2; k <= 2; k++) gy = Math.max(gy, g.terrain.groundAt(x + (k * half) / 2));
      const o = k === 'truck'
        ? g.createObj('carbody', rectPoly(TRUCK_W, TRUCK_H), x, gy + TRUCK_H / 2 + 0.03, 0, 'truck', { structure: true })
        : g.createObj('carbody', rectPoly(DOZER_W, DOZER_H), x, gy + DOZER_H / 2 + 0.03, 0, 'dozer', { structure: true });
      if (o) o.strengthMul = BIG_TOUGH;
      o?.body.sleep();
    }
  }
}
