/**
 * Building interiors. Each enterable building of the town (entities/backdrop) has a room past the
 * street's right wall (core/world). A room is furnished the first time you go in (so rooms you
 * never visit cost nothing) and stays as you left it: what you burnt stays burnt.
 * The door is a button: stand at a building's door in the street, or at a room's exit.
 */
import { BUILDINGS, UPPER_FLOORS, type RoomDef, type Furn } from '../data/buildings';
import { FIRE, FUNGUS, ACID, FROZEN, ELEC, FX } from '../data/effects';
import { MERULE, ARMILLAIRE } from '../data/fungi';
import { MATERIALS } from '../data/materials';
import { addEffect } from '../effects/tick';
import { ROOM_W, ROOM_H } from '../core/world';
import { color, P_SPARK, P_SMOKE, P_DOT } from '../fx/particles';
import { ROOM_EXIT_DX, ROOM_STAIRS_DX, roomAt, roomX0 } from '../core/world';

/** A building whose fire has gone this far has no stairs left: its upper storeys are out of reach. */
export const STAIRS_BURNT = 0.5;
export type Spot = 'exit' | 'up' | 'down';
import { rectPoly } from '../fracture/geometry';
import { KITS, roomTheme, ROOM_FULL, DRESS_MIN, DRESS_MAX, type KitItem } from '../data/roomkits';
import { scatterThing, saveObj, restoreObj, type SavedObj } from './sections';
import { SHOP_DX } from './supplies';
import { Rng } from '../core/rng';
import type { BackItem } from './backdrop';
import type { Game } from '../game';

/** room residents may go a little over the creature cap (only while the wizard is in their building) */
export const RESIDENT_EXTRA = 6;

export class RoomSystem {
  /** dressing pieces placed in all (tests) */
  dressed = 0;

  readonly built = new Set<number>();
  enters = 0;

  constructor(private g: Game) {}

  floorY(i: number): number {
    return this.g.terrain.groundAt(roomX0(i) + 1);
  }

  /** The building a room belongs to, and its storey (0 = ground floor). */
  building(i: number): BackItem | undefined {
    return this.g.backdrop.roomBuilding[i];
  }
  storey(i: number): number {
    return this.g.backdrop.roomFloor[i] ?? 0;
  }
  /** What the room is like: the shop downstairs, a flat / office / attic upstairs. */
  def(i: number): RoomDef | undefined {
    const b = this.building(i);
    if (!b || !b.bid) return undefined;
    const k = this.storey(i);
    const def = BUILDINGS[b.bid];
    if (k > 0 && def.levels?.[k - 1]) return def.levels[k - 1];
    if (k === 0 || def.interior === 'cave') return def.room; // deeper chambers of a cave / mine look alike
    if (b.bid === 'office') return UPPER_FLOORS[1]; // offices all the way up
    return UPPER_FLOORS[(b.room + k * 2) % UPPER_FLOORS.length];
  }

  /** the residents of rooms the wizard is not in: stored, brought back when he returns */
  private stash = new Map<number, { type: import('./types').CreatureType; x: number; carries?: import('../data/items').Item; talk?: { name: string; lines: readonly string[]; i: number; cd: number } }[]>();

  /** the furniture of rooms the wizard is not in: saved as it was, brought back when he returns */
  private stored = new Map<number, SavedObj[]>();

  /**
   * A building's rooms are alive only while the wizard is in it: their people and their furniture
   * exist then, and are stored (exactly as they were) when he leaves. Else every visited room would
   * keep its bodies forever, fill the world's budgets, and the next rooms would be refused their
   * furniture (empty rooms), and the street its villagers and police.
   */
  residents(): void {
    const g = this.g, pr = roomAt(g.player.x);
    const here = pr >= 0 ? this.building(pr) : null;
    let gone = false;
    for (const o of g.objs) {
      if (!o.alive || o.heldBy) continue;
      const r = roomAt(o.x);
      if (r < 0) continue;
      const b = this.building(r);
      if (!b || b === here) continue; // (the prison belongs to no building: it stays)
      const list = this.stored.get(r) ?? [];
      list.push(saveObj(o));
      this.stored.set(r, list);
      o.holds = undefined; // stored, not released
      o.payload = undefined;
      g.removeObj(o);
      gone = true;
    }
    if (gone) g.compactObjs();
    // (a room the wizard got into some other way than the door is furnished too)
    if (here && !this.built.has(pr)) this.build(pr);
    if (here) {
      for (let k = 0; k < here.floors; k++) {
        const i = here.room + k, list = this.stored.get(i);
        if (!list) continue;
        this.stored.delete(i);
        g.ensureRoom(list.length + 4);
        for (const so of list) restoreObj(g, so);
      }
    }
    for (const c of g.creatures.list) {
      if (!c.alive || c.dead || !c.stationed || c === g.prison.guard) continue;
      const r = roomAt(c.x);
      if (r < 0 || (here && this.building(r) === here)) continue;
      const list = this.stash.get(r) ?? [];
      list.push({ type: c.type, x: c.x, carries: c.carries, talk: c.talk });
      this.stash.set(r, list);
      g.creatures.remove(c);
    }
    if (here) {
      for (let k = 0; k < here.floors; k++) {
        const i = here.room + k, list = this.stash.get(i);

        if (!list) continue;
        this.stash.delete(i);
        for (const n of list) {
          const c = g.creatures.spawn(n.type, n.x, 0, RESIDENT_EXTRA);
          if (!c) continue;
          c.enteringFrom = 0;
          c.stationed = true;
          if (n.carries) c.carries = n.carries;
          if (n.talk) c.talk = n.talk;
        }
      }
    }
    if (g.creatures.list.some((c) => !c.alive)) g.creatures.list = g.creatures.list.filter((c) => c.alive);
  }

  /**
   * A rebuilt building is furnished anew: what was left in its rooms is cleared (bodies stay), and
   * the rooms are furnished again (with their people) the next time the wizard goes in, or now if he
   * is inside.
   */
  refurnish(b: BackItem): void {
    const g = this.g;
    if (b.room < 0) return;
    const pr = roomAt(g.player.x);
    for (let k = 0; k < b.floors; k++) {
      const i = b.room + k;
      if (!this.built.has(i)) continue;
      const kept = (this.stored.get(i) ?? []).filter((so) => so.statue);
      if (kept.length) this.stored.set(i, kept);
      else this.stored.delete(i);
      this.stash.delete(i);
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i || o.statue) continue;
        o.holds = undefined;
        o.payload = undefined;
        g.removeObj(o);
      }
      for (const c of g.creatures.list) if (c.alive && !c.dead && c.stationed && roomAt(c.x) === i) g.creatures.remove(c);
      this.built.delete(i);
      if (pr >= 0 && this.building(pr) === b) this.build(i);
    }
    g.compactObjs();
    g.creatures.list = g.creatures.list.filter((c) => c.alive);
  }

  /** A rebuilt building: its people come back (in the rooms that were furnished already). */
  repopulate(b: BackItem): void {
    const g = this.g;
    if (b.room < 0) return;
    for (let k = 0; k < b.floors; k++) {
      const i = b.room + k;
      // (people stored while the wizard is away come back on their own)
      if (!this.built.has(i) || this.stash.has(i)) continue;
      const def = this.def(i);
      if (!def) continue;
      const x0 = roomX0(i);
      for (const n of def.npcs) {
        const have = g.creatures.list.some((c) => c.alive && !c.dead && c.type === n.type && roomAt(c.x) === i && Math.abs(c.x - (x0 + n.x)) < 4);
        if (have) continue;
        const c = g.creatures.spawn(n.type, x0 + n.x, 0, RESIDENT_EXTRA);
        if (!c) continue;
        c.enteringFrom = 0;
        c.stationed = true;
        if (n.name && n.lines) c.talk = { name: n.name, lines: n.lines, i: 0, cd: 0 };
      }
    }
  }

  /** Furnish a room and put its people and its find in it (once). */
  build(i: number): void {
    if (this.built.has(i)) return;
    const g = this.g;
    const def = this.def(i);
    this.built.add(i);
    if (!def) return;
    const x0 = roomX0(i), floor = this.floorY(i);
    // room for all of it under the body cap (old debris goes first: a room is never half furnished)
    let need = DRESS_MAX * 2 + 4;
    for (const f of def.furniture) need += f.n ?? 1;
    g.ensureRoom(need);
    for (const f of def.furniture) {
      const n = f.n ?? 1;
      for (let k = 0; k < n; k++) {
        const x = x0 + f.x + k * (f.w + (f.gap ?? 0.05));
        const o = g.createObj(f.mat, rectPoly(f.w, f.h), x, floor + (f.y ?? 0) + f.h / 2 + 0.005, 0, f.tag ?? 'block', { structure: true });
        if (o && f.payload !== undefined) o.payload = f.payload;
        if (o) o.look = f.look ?? inferLook(f);
        if (o && f.holds) {
          o.holds = f.holds;
          o.releaseOn = f.releaseOn;
        }
        // placed exactly at rest: let it sleep until something hits it
        o?.body.sleep();
      }
    }
    this.dress(i, def, x0, floor);
    for (const n of def.npcs) {
      const c = g.creatures.spawn(n.type, x0 + n.x, 0, RESIDENT_EXTRA);
      if (c) {
        c.enteringFrom = 0;
        c.stationed = true;
        if (n.carries) c.carries = n.carries;
        if (n.name && n.lines) c.talk = { name: n.name, lines: n.lines, i: 0, cd: 0 };
      }
    }
  }

  /**
   * Fill the free floor with the room's theme kit (data/roomkits.ts): chairs and desks in offices,
   * drums and gas bottles in the power station, boulders in caves... Small things go on tables.
   * The street door, the stairs, the shop counter and the people's spots are kept clear.
   */
  private dress(i: number, def: RoomDef, x0: number, floor: number): void {
    const b = this.building(i);
    if (!b || !b.bid) return;
    const kit = KITS[roomTheme(b.bid, def)];
    const R = new Rng(7919 + i * 104729);
    const busy: [number, number][] = [[0, ROOM_EXIT_DX + 1.3], [ROOM_W - 0.3, ROOM_W]];
    // (the stairs up, if there is a storey above)
    if (this.storey(i) + 1 < b.floors) busy.push([ROOM_STAIRS_DX - 1.3, ROOM_W]);
    let own = 0;
    for (const f of def.furniture) {
      const n = f.n ?? 1;
      own += n;
      // (special pieces, finds and secrets keep a clear stretch around them: nothing in the way)
      if ((f.y ?? 0) > 0.05) continue; // (it stands on something already counted)
      const m = f.tag === 'gator' || f.tag === 'button' ? 2.5 : f.holds ? 1.0 : f.tag && f.tag !== 'block' ? 0.6 : 0.3;
      busy.push([f.x - f.w / 2 - m, f.x + (n - 1) * (f.w + (f.gap ?? 0.05)) + f.w / 2 + m]);
    }
    for (const n of def.npcs) busy.push([n.x - 0.45, n.x + 0.45]);
    if (b.bid === 'pawnshop' && this.storey(i) === 0) busy.push([SHOP_DX - 1.8, SHOP_DX + 1.8]);
    const want = Math.max(DRESS_MIN, Math.min(DRESS_MAX, ROOM_FULL - own));
    const big = kit.filter((k) => !k.small), small = kit.filter((k) => k.small);
    const pick = (list: KitItem[]): KitItem => {
      let tot = 0;
      for (const k of list) tot += k.weight ?? 1;
      let r = R.range(0, tot);
      for (const k of list) if ((r -= k.weight ?? 1) <= 0) return k;
      return list[list.length - 1]!;
    };
    // tops to put small things on: the room's own tables, counters, benches (and the dressing's)
    const tops: { x: number; w: number; y: number; used: number }[] = [];
    for (const f of def.furniture) {
      const look = f.look ?? inferLook(f);
      if ((f.y ?? 0) > 0.05 || f.holds || (f.tag && f.tag !== 'block')) continue;
      if (look === 'table' || look === 'counter' || look === 'workbench' || look === 'console' || look === 'safe') {
        for (let k = 0; k < (f.n ?? 1); k++) tops.push({ x: f.x + k * (f.w + (f.gap ?? 0.05)), w: f.w, y: f.h, used: 0 });
      }
    }
    // (something already standing on it? then it is not free)
    for (const f of def.furniture) {
      if ((f.y ?? 0) <= 0.05) continue;
      for (let k = 0; k < (f.n ?? 1); k++) {
        const fx = f.x + k * (f.w + (f.gap ?? 0.05));
        for (const t of tops) if (Math.abs(fx - t.x) < t.w / 2 + 0.3) t.used = 9;
      }
    }
    let placed = 0;
    for (let tries = 0; tries < 300 && placed < want && big.length > 0; tries++) {
      // (after many misses, only the narrow things: there is always room for a chair or a pot)
      const k = tries < 150 ? pick(big) : pick(big.filter((b) => (b.w ?? 0.8) <= 0.6).concat(big.slice(0, 1)));
      const w = k.w ?? 0.8;
      const x = R.range(0.3 + w / 2, ROOM_W - 0.3 - w / 2);
      if (busy.some(([a, c]) => x + w / 2 > a && x - w / 2 < c)) continue;
      if (!this.dressPiece(k, x0 + x, floor)) continue;
      busy.push([x - w / 2 - R.range(0.3, 0.9), x + w / 2 + R.range(0.3, 0.9)]);
      placed++;
      if (k.top) tops.push({ x, w, y: k.h ?? 0.8, used: 0 });
    }
    // still short: a sweep along the floor puts the narrowest things in every gap left
    if (placed < want && big.length > 0) {
      const narrow = big.slice().sort((a, b) => (a.w ?? 0.8) - (b.w ?? 0.8)).slice(0, 3);
      for (let x = 0.4; x < ROOM_W - 0.4 && placed < want; x += 0.1) {
        const k = narrow[placed % narrow.length]!, w = k.w ?? 0.8, cx = x + w / 2;
        if (cx + w / 2 > ROOM_W - 0.3) break;
        if (busy.some(([a, c]) => cx + w / 2 + 0.15 > a && cx - w / 2 - 0.15 < c)) continue;
        if (!this.dressPiece(k, x0 + cx, floor)) continue;
        busy.push([cx - w / 2 - 0.3, cx + w / 2 + 0.3]);
        placed++;
        x = cx + w / 2 + 0.3;
      }
    }
    // a cup, a monitor, a bust on the tables: always (and more of them if the floor was too full)
    if (small.length === 0) return;
    for (const t of tops) {
      if (t.used > 0) continue;
      const m = t.w > 1.3 && placed < want ? 2 : 1;
      for (let j = 0; j < m; j++) {
        const s = pick(small), sw = s.w ?? 0.3;
        const sx = m === 1 ? R.range(-0.2, 0.2) * t.w : (j === 0 ? -0.25 : 0.25) * t.w;
        if (Math.abs(sx) + sw / 2 > t.w / 2) continue;
        if (this.dressPiece(s, x0 + t.x + sx, floor + t.y)) {
          placed++;
          t.used++;
        }
      }
    }
  }

  private dressPiece(k: KitItem, x: number, y: number): boolean {
    const g = this.g;
    let o;
    if (k.kind) {
      const s = scatterThing(k.kind, x, y);
      if (!s) return false;
      o = g.createObj(s.mat, s.poly, s.x, s.y, 0, s.tag, { structure: true });
      if (o && s.payload !== undefined) o.payload = s.payload;
    } else {
      const w = k.w ?? 0.8, h = k.h ?? 0.8;
      o = g.createObj(k.mat ?? 'wood', rectPoly(w, h), x, y + h / 2 + 0.005, 0, 'block', { structure: true });
      if (o) o.look = k.look;
    }
    if (!o) return false;
    o.body.sleep();
    this.dressed++;
    return true;
  }

  /**
   * The building acts on its room: when it burns, flames come through the walls and ceiling and
   * catch what is inside (embers on the floor, burning bits falling); when it rots, the mérule
   * creeps onto the wooden furniture; a frozen building frosts the room; a blasted one sheds plaster.
   */
  private fromOutside(i: number, b: { fire: number; rot: number; strain: number; frost: number; damage: number }, dt: number): void {
    const g = this.g, R = g.rng;
    const x0 = roomX0(i), floor = this.floorY(i);
    const here = roomAt(g.player.x) === i;
    if (b.fire > 0.3) {
      if (R.chance(0.25 * b.fire)) g.ground.add('ember', x0 + R.range(0, ROOM_W), x0 + R.range(0, ROOM_W), 0.05 * b.fire);
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i || o.mat.flammability <= 0) continue;
        if (R.chance(0.04 * b.fire)) addEffect(o.fx, o.mat, 0, 0.25 * b.fire);
      }
      if (here) {
        // burning bits and smoke under the ceiling
        for (let k = 0; k < 2; k++) {
          const x = x0 + R.range(0.5, ROOM_W - 0.5);
          g.particles.emit(P_SPARK, x, floor + ROOM_H - 0.4, R.range(-0.5, 0.5), R.range(-1.5, -0.3), R.range(0.6, 1.1), 0.05, color('#ffb347'), -6, 0.5);
          g.particles.emit(P_SMOKE, x, floor + ROOM_H - 0.6, R.range(-0.6, 0.6), R.range(-0.2, 0.2), R.range(1.5, 2.5), R.range(0.4, 0.8), color('#3b3533'), 0, 0.8);
        }
      }
    }
    if (b.rot > 0.3 && b.strain !== undefined) {
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i || !o.mat.organic) continue;
        if (R.chance(0.01 * b.rot)) g.fungi.infect(o.fx, o.mat, b.strain === ARMILLAIRE ? ARMILLAIRE : MERULE, 0.05);
      }
    }
    if (b.frost > 0.4) {
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i) continue;
        if (R.chance(0.02)) addEffect(o.fx, o.mat, 4, 0.04 * b.frost);
      }
    }
    if (b.damage > 0.4 && here && R.chance(0.15 * b.damage)) {
      const x = x0 + R.range(0.5, ROOM_W - 0.5);
      for (let k = 0; k < 3; k++) g.particles.emit(P_DOT, x + R.range(-0.2, 0.2), floor + ROOM_H - 0.4, R.range(-0.5, 0.5), R.range(-1, 0), R.range(0.8, 1.4), R.range(0.04, 0.08), color('#d8d0c0'), -14, 0.2);
    }
    void MATERIALS;
  }

  /** The street door the wizard stands at, if any. */
  doorAt(x: number, y: number): BackItem | null {
    if (roomAt(x) >= 0) return null;
    for (const d of this.g.backdrop.doors) {
      if (Math.abs(x - d.doorX) < 0.9 && y - this.g.terrain.groundAt(d.doorX) < 2.4) return d;
    }
    return null;
  }

  /** Standing at the exit inside room i? */
  atExit(x: number): boolean {
    return this.spotAt(x) !== null;
  }

  /**
   * Where the wizard stands inside: at the street door (ground floor, left), the stairs down
   * (upper storeys, left) or the stairs up (right, if there is a storey above and the stairs have
   * not burnt). Null elsewhere.
   */
  spotAt(x: number): Spot | null {
    const i = roomAt(x);
    if (i < 0) return null;
    const b = this.building(i), k = this.storey(i);
    if (Math.abs(x - (roomX0(i) + ROOM_EXIT_DX)) < 1.0) return k === 0 ? 'exit' : 'down';
    if (b && k + 1 < b.floors && Math.abs(x - (roomX0(i) + ROOM_STAIRS_DX)) < 1.0) return b.burnt < STAIRS_BURNT ? 'up' : null;
    return null;
  }

  /** Where someone arriving in room i by this way stands. */
  arrival(i: number, from: 'street' | 'below' | 'above'): number {
    return roomX0(i) + (from === 'below' ? ROOM_EXIT_DX + 0.6 : from === 'above' ? ROOM_STAIRS_DX - 0.6 : ROOM_EXIT_DX + 0.6);
  }

  /** Go in / come out. Returns true if the wizard moved. */
  use(): boolean {
    const g = this.g, p = g.player;
    if (p.dead) return false;
    const inside = roomAt(p.x);
    if (inside >= 0) {
      const spot = this.spotAt(p.x);
      const d = this.building(inside);
      if (!spot || !d) return false;
      if (spot === 'exit') {
        g.teleportPlayer(d.doorX, g.terrain.groundAt(d.doorX) + 1.0);
        this.residents();
        g.sound('wood', d.doorX, 0.8);
        return true;
      }
      // up the stairs: arrive at the stairs down of the storey above; down: at the stairs up below
      const to = spot === 'up' ? inside + 1 : inside - 1;
      this.build(to);
      const x = this.arrival(to, spot === 'up' ? 'below' : 'above');
      g.teleportPlayer(x, this.floorY(to) + 1.0);
      g.sound('wood', x, 0.6);
      g.popups.add(this.storey(to) === 0 ? 'GROUND FLOOR' : 'FLOOR ' + this.storey(to), x, this.floorY(to) + 2.6, '#fffaf0', 0.8, 1, 'storey');
      return true;
    }
    const d = this.doorAt(p.x, p.y);
    if (!d || d.room < 0) return false;
    this.build(d.room);
    const x = roomX0(d.room) + ROOM_EXIT_DX + 0.6;
    g.teleportPlayer(x, this.floorY(d.room) + 1.0);
    this.residents();
    this.enters++;
    g.sound('wood', x, 0.8);
    return true;
  }

  /**
   * 10 Hz: what happens inside shows on the building outside (and its walls inside): a fire in
   * the bakery sets the bakery alight, mérule in the museum rots the museum, a frozen room frosts it.
   */
  tick(dt: number): void {
    const g = this.g;
    this.residents();
    if (this.built.size === 0) return;
    for (const i of this.built) {
      const b = this.building(i);
      if (!b) continue;
      let fire = 0, rot = 0, acid = 0, frost = 0, elec = 0;
      for (const o of g.objs) {
        if (!o.alive || roomAt(o.x) !== i) continue;
        const v = o.fx.v;
        if (v[FIRE]! >= FX.fire.burningAt) fire += v[FIRE]!;
        if (v[FUNGUS]! > 0.3 && (o.fx.strain === MERULE || o.fx.strain === ARMILLAIRE)) rot += v[FUNGUS]!;
        acid += v[ACID]!;
        frost += v[FROZEN]!;
        if (v[ELEC]! > 0.3) elec = 1;
      }
      if (fire > 0 && b.burnt < 1 && !g.backdrop.stony(b)) b.fire = Math.min(1, b.fire + fire * 0.06 * dt);
      this.fromOutside(i, b, dt);
      if (rot > 0) b.rot = Math.min(1, b.rot + rot * 0.02 * dt);
      if (acid > 0) b.etched = Math.min(1, b.etched + acid * 0.01 * dt);
      if (frost > 1) b.frost = Math.min(1, b.frost + frost * 0.02 * dt);
      if (elec) b.elec = 1;
    }
  }
}

/**
 * What a piece of furniture looks like, guessed from its material and size (when the room data
 * does not say): a small glass thing is a vial or a jar, a low wooden thing a chair or a table...
 */
export function inferLook(f: Furn): string | undefined {
  if (f.tag && f.tag !== 'block') return undefined;
  const w = f.w, h = f.h, up = (f.y ?? 0) > 0;
  switch (f.mat) {
    case 'glass':
      if (w <= 0.1) return undefined;
      if (w >= 1.4 && h >= 1.4) return 'lens';
      if (w >= 1.1 && h >= 0.6 && h <= 1 && up) return 'tv';
      if (w >= 0.55 && h >= 0.65 && h <= 1) return 'mirror';
      if (w <= 0.5 && h <= 0.6) return w / h < 0.75 ? 'vial' : 'jar';
      if (w <= 0.6 && h <= 1) return 'jar';
      return undefined;
    case 'wood':
      if (h >= 1.5) return w >= 1.15 ? 'bookcase' : 'wardrobe';
      if (w >= 0.35 && w <= 0.6 && h >= 0.4 && h <= 0.6) return 'chair';
      if (w >= 1.6 && h <= 0.6) return 'bed';
      if (h >= 0.7 && h <= 1.05 && w >= 2.3) return 'counter';
      if (h >= 0.7 && h <= 1.05 && w >= 0.9) return 'table';
      if (w >= 0.8 && w <= 1 && h >= 1.3 && h < 1.5) return 'shelf';
      return undefined;
    case 'metal':
      if (w <= 0.55 && h >= 2) return 'coil';
      if (h >= 1.7) return w <= 1 ? 'locker' : 'machine';
      if (w >= 0.5 && w <= 0.7 && h >= 1.2 && h <= 1.45) return 'cabinet';
      if (w >= 1 && w <= 1.2 && h >= 0.9 && h <= 1.1) return 'safe';
      if (w >= 1.6 && h <= 1.05 && h >= 0.5) return h >= 0.95 ? 'console' : 'workbench';
      if (w >= 1.1 && h >= 1.2) return 'machine';
      return undefined;
    case 'stone':
      if (w >= 1.3 && h >= 1.4) return 'fireplace';
      if (w >= 0.65 && w <= 0.85 && h >= 0.95 && h <= 1.25) return 'pedestal';
      if (w <= 0.55 && h <= 0.55 && up) return 'bust';
      return undefined;
    case 'hay':
      if (w >= 1.6 && h <= 0.7) return 'sofa';
      if (w >= 0.6 && w <= 0.8 && h >= 0.45 && h <= 0.6) return 'sack';
      if (w <= 0.55 && h <= 0.45) return 'bread';
      return undefined;
    case 'porcelain':
      return w <= 0.3 ? 'cup' : undefined;
    case 'plastic':
      return w <= 0.5 && h <= 0.45 ? 'pot' : undefined;
  }
  return undefined;
}