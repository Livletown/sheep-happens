/**
 * Getting caught, prison, and the police's nastier tools.
 * - Arrest: when enough policemen pile onto the wizard (ARREST_COPS around him, fewer if he is
 *   handcuffed) he is BUSTED: off to a cell, the alert is wiped, his tools are confiscated
 *   (telekinesis is his own power: they can't take that).
 * - Escape (no money involved): the cell's barred gate opens with the key lying on the guard's
 *   table in the corridor. Telekinesis can fetch it through the bars... but if the guard sees
 *   the key move he grabs it back and tazes the wizard. Wait for him to walk away, or knock him
 *   out first (throw the stool / bucket at him, or throw HIM). The door at the end of the
 *   corridor leads back out: and that's a crime (one star).
 * - Bear traps: from 4 stars the police set traps in the wizard's path (stuck for a moment).
 */
import RAPIER from '@dimforge/rapier2d-compat';
import { ROOM_W, ROOM_H, MAX_ROOMS, roomX0, roomAt } from '../core/world';
import { G_GROUND, groups } from '../core/config';
import { rectPoly } from '../fracture/geometry';
import { CRIME } from './police';
import type { Creature, Obj } from './types';
import type { Game } from '../game';

/** the prison is the last room of the interiors (it has no street door: you get there arrested) */
export const PRISON_ROOM = MAX_ROOMS - 1;
export const ARREST_COPS = 5;
export const ARREST_COPS_CUFFED = 3;
export const ARREST_R = 2.6;
export const GATE_DX = 6.6;
export const KEY_DX = 11;
export const PRISON_EXIT_DX = ROOM_W - 1.4;
/**
 * The key must stay where telekinesis can reach it: knocked to the floor right of the table it would
 * lie under the jump button (bottom right of the screen), so after KEY_BACK_T s there it is put back.
 */
export const KEY_MAX_DX = KEY_DX + 1.4;
export const KEY_BACK_T = 1.2;

export interface Trap {
  x: number;
  armed: boolean;
}

export class Prison {
  inside = false;
  gate: RAPIER.Collider | null = null;
  key: Obj | null = null;
  guard: Creature | null = null;
  bustT = 0;
  arrests = 0;
  escapes = 0;
  readonly traps: Trap[] = [];
  private trapT = 6;
  private built = false;
  private keyAwayT = 0;

  constructor(private g: Game) {}

  get x0(): number {
    return roomX0(PRISON_ROOM);
  }
  get floor(): number {
    return this.g.rooms.floorY(PRISON_ROOM);
  }
  get gateOpen(): boolean {
    return !this.gate;
  }

  /** Every step. */
  step(dt: number): void {
    const g = this.g, p = g.player;
    if (this.bustT > 0) {
      this.bustT -= dt;
      if (this.bustT <= 0) this.imprison();
      return;
    }
    if (this.inside) {
      // the key can't be lost: remade on the table if it is gone, put back if it lies out of reach
      if (!this.key || !this.key.alive) this.makeKey();
      const k = this.key;
      if (k && k.alive && !this.gateOpen) {
        const v = k.body.linvel();
        const away = k.heldBy === 0 && Math.hypot(v.x, v.y) < 0.5 && (k.x > this.x0 + KEY_MAX_DX || k.x < this.x0 + 0.3 || k.y < this.floor - 0.5);
        this.keyAwayT = away ? this.keyAwayT + dt : 0;
        if (this.keyAwayT > KEY_BACK_T) {
          this.keyAwayT = 0;
          this.putKeyBack();
        }
      }
      if (this.gate && k && k.alive && Math.abs(k.x - (this.x0 + GATE_DX)) < 0.9) this.openGate();
      // the guard sees the key moving: he takes it back and tazes the wizard
      const gd = this.guard;
      if (k && k.alive && gd && gd.alive && !gd.dead && gd.state !== 'limp') {
        const v = k.body.linvel();
        // held by telekinesis, or moving away from the table (not just settling on it)
        const moving = k.heldBy > 0 || (Math.hypot(v.x, v.y) > 0.8 && Math.abs(k.x - (this.x0 + KEY_DX)) > 0.6);
        if (moving && Math.abs(gd.x - k.x) < 6 && Math.sign(k.x - gd.x) === gd.facing) {
          if (g.grab && g.grab.ent === k) g.grabEnd(0, 0);
          this.putKeyBack();
          p.shot(0, 0, true);
          p.toolLock = Math.max(p.toolLock, 2.5);
          g.popups.add('HEY! MY KEY!', gd.x, gd.y + 1.5, '#9fc3ff', 0.9, 1.4, 'guard');
          g.sound('hey', gd.x, 1);
        }
      }
      if (roomAt(p.x) !== PRISON_ROOM) this.inside = false;
      return;
    }
    // arrest: enough policemen right on him
    if (p.dead || g.stealth.concealed || roomAt(p.x) === PRISON_ROOM) return;
    let n = 0;
    for (const c of g.creatures.list) if (c.alive && !c.dead && c.type === 'police' && Math.hypot(c.x - p.x, c.y - p.y) < ARREST_R) n++;
    if (n >= (p.cuffT > 0 ? ARREST_COPS_CUFFED : ARREST_COPS)) this.bust();
  }

  /** 10 Hz: traps. */
  tick(dt: number): void {
    const g = this.g, p = g.player;
    // from 4 stars the police lay bear traps where the wizard is heading
    if (g.wanted.stars >= 4 && !this.inside && roomAt(p.x) < 0) {
      this.trapT -= dt;
      if (this.trapT <= 0 && this.traps.length < 5) {
        this.trapT = g.rng.range(6, 10);
        const x = p.x + (p.facing || 1) * g.rng.range(5, 9);
        this.traps.push({ x, armed: true });
        g.popups.add('a trap!', x, g.terrain.groundAt(x) + 0.8, '#c9a227', 0.5, 1);
      }
    }
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i]!;
      if (t.armed && !p.dead && !g.vehicle.driving && p.grounded && Math.abs(p.x - t.x) < 0.45) {
        t.armed = false;
        p.trapT = 3;
        p.hurt(12, 'shot');
        g.popups.add('SNAP!', t.x, p.y + 1.2, '#ff9a8a', 0.9, 1);
        g.sound('clang', t.x, 1);
      }
      if (!t.armed && p.trapT <= 0) this.traps.splice(i, 1);
      else if (Math.abs(t.x - p.x) > 80) this.traps.splice(i, 1);
    }
  }

  private bust(): void {
    const g = this.g, p = g.player;
    this.bustT = 1.2;
    p.toolLock = Math.max(p.toolLock, 2);
    p.stunT = 1.5;
    g.popups.add('BUSTED!', p.x, p.y + 2, '#9fc3ff', 1.6, 1.8, 'busted');
    g.sound('horn', p.x, 1);
  }

  /** Off to the cell. */
  imprison(): void {
    const g = this.g, p = g.player;
    this.build();
    this.arrests++;
    if (g.vehicle.driving) g.vehicle.exit();
    if (g.stealth.bin) g.stealth.leaveBin();
    if (g.grab) g.grabEnd(0, 0);
    g.weapons.triggerUp();
    g.aimActive = false;
    // the police go back to the station; the alert is wiped
    for (const c of g.creatures.list.slice()) if (c.alive && c.type === 'police' && !c.stationed) g.creatures.remove(c);
    g.creatures.list = g.creatures.list.filter((c) => c.alive);
    g.wanted.forgive(0);
    p.cuffT = 0;
    p.trapT = 0;
    p.fireT = 0;
    this.traps.length = 0;
    this.resetCell();
    g.teleportPlayer(this.x0 + 2.5, this.floor + 1);
    // his things are confiscated (telekinesis is his own power)
    g.inv.locked = true;
    g.inv.version++;
    g.setTool('hand');
    g.stealth.disguised = false;
    g.stealth.invisibleT = 0;
    this.inside = true;
    g.popups.add('PRISON', this.x0 + 3, this.floor + 3, '#fffaf0', 1.2, 2, 'prison');
  }

  /** The cell, its gate, the guard and the key (built once). */
  private build(): void {
    const g = this.g;
    if (this.built) return;
    this.built = true;
    const x0 = this.x0, f = this.floor;
    for (const [mat, w, h, x] of [['wood', 1.8, 0.45, 1.6], ['wood', 0.45, 0.45, 4.2], ['metal', 0.35, 0.35, 5.2]] as const) {
      const o = g.createObj(mat, rectPoly(w, h), x0 + x, f + h / 2 + 0.005, 0, 'block', { structure: true });
      o?.body.sleep();
    }
    // the guard's table is fixed furniture (so a telekinesis tap on the key takes the key)
    const t = g.world.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.425).setTranslation(x0 + KEY_DX, f + 0.425).setCollisionGroups(groups(G_GROUND, 0xffff)).setFriction(0.6), g.groundBody);
    g.owner.set(t.handle, { kind: 'ground' });
  }

  /** A fresh cell: gate shut, key on the table, a guard on duty. */
  private resetCell(): void {
    const g = this.g, x0 = this.x0, f = this.floor;
    if (!this.gate) {
      const body = g.groundBody;
      const d = RAPIER.ColliderDesc.cuboid(0.08, ROOM_H / 2).setTranslation(x0 + GATE_DX, f + ROOM_H / 2).setCollisionGroups(groups(G_GROUND, 0xffff)).setFriction(0.3);
      this.gate = g.world.createCollider(d, body);
      g.owner.set(this.gate.handle, { kind: 'ground' });
    }
    if (!this.key || !this.key.alive) this.makeKey();
    else this.putKeyBack();
    void x0;
    void f;
    if (!this.guard || !this.guard.alive || this.guard.dead) {
      const c = g.creatures.spawn('police', x0 + 13, 0);
      if (c) {
        c.enteringFrom = 0;
        c.stationed = true;
        this.guard = c;
      }
    }
  }

  /** The key on the guard's table: unbreakable (it must never be lost). */
  private makeKey(): void {
    const o = this.g.createObj('metal', rectPoly(0.42, 0.16), this.x0 + KEY_DX, this.floor + 0.94, 0, 'block', { structure: true });
    if (o) o.keep = true;
    this.key = o;
  }

  private putKeyBack(): void {
    const k = this.key;
    if (!k || !k.alive) return;
    k.body.setTranslation({ x: this.x0 + KEY_DX, y: this.floor + 0.94 }, true);
    k.body.setRotation(0, true);
    k.body.setLinvel({ x: 0, y: 0 }, true);
    k.body.setAngvel(0, true);
  }

  private openGate(): void {
    const g = this.g;
    if (!this.gate) return;
    g.owner.delete(this.gate.handle);
    g.world.removeCollider(this.gate, true);
    this.gate = null;
    g.popups.add('CLICK! The cell is open.', this.x0 + GATE_DX, this.floor + 2.5, '#ffd166', 0.8, 2, 'prison');
    g.sound('clang', this.x0 + GATE_DX, 1);
  }

  /** At the corridor's end door? */
  atExit(x: number): boolean {
    return roomAt(x) === PRISON_ROOM && Math.abs(x - (this.x0 + PRISON_EXIT_DX)) < 1;
  }

  /** Out through the door: back in the street (and that's a crime). */
  escape(): void {
    const g = this.g;
    const st = g.backdrop.doors.find((d) => d.bid === 'police');
    const x = st ? st.doorX : 30;
    this.inside = false;
    this.escapes++;
    // he grabs his things on the way out
    g.inv.locked = false;
    g.inv.version++;
    g.teleportPlayer(x, g.terrain.groundAt(x) + 1.2);
    g.popups.add('ESCAPED!', x, g.terrain.groundAt(x) + 3, '#ffd166', 1.3, 2, 'prison');
    g.wanted.add(CRIME.escape);
    g.stealth.seen(x);
  }
}
