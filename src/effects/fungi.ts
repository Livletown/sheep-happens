/**
 * Fungus species behaviour on objects: what each strain does while it grows and what the object
 * becomes when the fungus matures. Also the armillaire rhizomorphs: real rope joints that tie
 * infected things to each other and to the ground, and carry fire, electricity and fungus.
 */
import RAPIER from '@dimforge/rapier2d-compat';
import { FIRE, FUNGUS, WET, FROZEN, ELEC, FX } from '../data/effects';
import { MATERIALS, type Material } from '../data/materials';
import { STRAINS, MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU, strainDef } from '../data/fungi';
import type { EffectState } from './state';
import { addEffect } from './tick';
import type { Game } from '../game';
import type { Obj, Hashed } from '../entities/types';
import { color, P_DROP, P_INK, P_SPORE } from '../fx/particles';
import { convexHull, recenter } from '../fracture/geometry';

/** Maximum fungus a zone, cloud or ground patch adds directly (spores -> infected). */
export const SPORE_CAP = 0.35;
export const LINK_CAP = 40;

export interface Link {
  a: Obj;
  /** null = anchored in the ground */
  b: Obj | null;
  joint: RAPIER.ImpulseJoint;
  gx: number;
  gy: number;
  alive: boolean;
}

export class FungusSystem {
  links: Link[] = [];
  private buf: Hashed[] = [];

  constructor(private g: Game) {}

  /**
   * Seed spores of `strain` (never fast-forwards an infection past `cap`). Another strain already
   * growing there fights back: the newcomer first has to eat it.
   */
  infect(fx: EffectState, m: Material, strain: number, amt: number, cap = SPORE_CAP): void {
    if (amt <= 0) return;
    const v = fx.v[FUNGUS]!;
    if (v > 0.02 && fx.strain !== strain) {
      const left = v - amt * 0.6;
      if (left > 0) {
        fx.v[FUNGUS] = left;
        return;
      }
      fx.v[FUNGUS] = 0;
      fx.strain = strain;
      addEffect(fx, m, FUNGUS, Math.min(-left, cap));
      return;
    }
    if (v >= cap) return;
    fx.strain = strain;
    addEffect(fx, m, FUNGUS, Math.min(amt, cap - v));
  }

  /**
   * Per-object strain behaviour, 10 Hz, after the effect lifecycle. Returns true if the object
   * was transformed away (removed).
   */
  objTick(o: Obj, dt: number): boolean {
    const g = this.g, fx = o.fx, fu = fx.v[FUNGUS]!;
    const sd = strainDef(fx.strain);
    // gravity scale back to normal when no puffballs hold the object up
    if (fx.strain !== PUFFBALL || fu < 0.5) this.setGravity(o, 1);
    if (fu <= 0.01) return false;
    const R = g.rng;
    // mycelium goes into the ground under things resting on it
    const gy = g.terrain.groundAt(o.x);
    if (o.y - o.radius - gy < 0.3) g.ground.addMyc(o.x - o.radius * 0.6, o.x + o.radius * 0.6, fx.strain, sd.groundSeed * fu);
    switch (fx.strain) {
      case MERULE:
        // Serpula lacrymans "weeps": water drops bead on the fruiting body
        if (fu > 0.45) {
          fx.v[WET] = Math.min(1, fx.v[WET]! + 0.03 * dt);
          if (R.chance(0.25)) g.particles.emit(P_DROP, o.x + R.range(-o.radius, o.radius) * 0.5, o.y - o.radius * 0.3, 0, -0.4, 0.8, 0.045, color('#8fc6ff'), -12, 0.2);
        }
        break;
      case PUFFBALL:
        // puffballs swell into balloons: the object gets lighter than air
        if (fu >= 0.5) this.setGravity(o, 1 - (fu - 0.5) * 2.7);
        break;
      case COPRIN:
        // ink caps digest themselves: the object deliquesces into black ink
        if (fu > 0.6 && fx.v[FROZEN]! < 0.3) {
          fx.scale -= 0.07 * (fu - 0.5) * dt;
          if (R.chance(0.45)) g.particles.emit(P_INK, o.x + R.range(-o.radius, o.radius) * 0.6, o.y - o.radius * 0.4, R.range(-0.3, 0.3), -0.5, 1.2, R.range(0.04, 0.08), color('#1b1b22'), -12, 0.2);
          if (fx.scale < FX.acid.minScale || o.area * fx.scale * fx.scale < FX.acid.minArea) {
            this.inkMelt(o);
            return true;
          }
        }
        break;
      case ARMILLAIRE:
        if (fu >= 0.45 && o.links < 2 && this.links.length < LINK_CAP && R.chance(0.12) && !o.heldBy) this.growLink(o);
        break;
      case CORDYCEPS:
        if (fu > 0.7 && R.chance(0.05)) g.particles.emit(P_SPORE, o.x, o.y + o.radius, R.range(-0.4, 0.4), 0.6, 1.4, 0.05, color(sd.light), 0.2, 0.6);
        break;
      case AMADOU:
        break;
    }
    return false;
  }

  /** The fungus reached maturity on an object. Returns true if the object is gone (transformed). */
  mature(o: Obj): boolean {
    const g = this.g, fx = o.fx;
    const sd = strainDef(fx.strain);
    switch (sd.mature) {
      case 'rot': {
        g.rotObj(o);
        return true;
      }
      case 'spire':
        g.gases.add('spore', o.x, o.y + o.radius, 1.1, 5, fx.strain, 0.55);
        g.sound('spore', o.x, 0.6);
        fx.v[FUNGUS] = sd.afterMature;
        return false;
      case 'burst': {
        g.gases.add('spore', o.x, o.y, 1.6 + o.radius, 6, fx.strain, 0.7);
        g.popups.add('PFFF!', o.x, o.y + 1, '#f4f0e6', 0.9, 0.9);
        g.sound('pop', o.x, 0.9);
        g.sound('spore', o.x, 0.9);
        fx.v[FUNGUS] = 0;
        this.setGravity(o, 1);
        o.body.applyImpulse({ x: g.rng.range(-1, 1) * o.body.mass(), y: o.body.mass() }, true);
        g.chaos.add(2);
        return false;
      }
      case 'ink':
        this.inkMelt(o);
        return true;
      case 'brackets':
        this.dropBrackets(o);
        fx.v[FUNGUS] = sd.afterMature;
        return false;
    }
    return false;
  }

  setGravity(o: Obj, s: number): void {
    const q = Math.round(s * 10) / 10;
    if (q === o.gscale) return;
    o.gscale = q;
    o.body.setGravityScale(q, true);
  }

  /** Ink cap: the whole object turns into ink on the ground (nothing disappears). */
  inkMelt(o: Obj): void {
    const g = this.g, R = g.rng;
    const area = o.area * o.fx.scale * o.fx.scale;
    const n = Math.min(26, 8 + Math.round(area * 30));
    const c = color('#1b1b22');
    for (let i = 0; i < n; i++) {
      const a = R.range(0, Math.PI * 2), sp = R.range(0.5, 3);
      g.particles.emit(P_INK, o.x + Math.cos(a) * o.radius * 0.4, o.y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp, R.range(0.5, 1.2), R.range(0.05, 0.1), c, -14, 0.2);
    }
    g.ground.add('ink', o.x - o.radius - 0.4, o.x + o.radius + 0.4, 0.25 + area * 0.6);
    g.sound('blub', o.x, 0.7);
    g.chaos.add(2);
    g.removeObj(o);
  }

  /** Amadou: hoof-shaped tinder brackets break off and fall (separate, very flammable objects). */
  private dropBrackets(o: Obj): void {
    const g = this.g;
    const n = o.radius > 0.5 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const side = k === 0 ? g.rng.sign() : -1;
      const pts: number[] = [];
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI;
        pts.push(Math.cos(a) * 0.26, Math.sin(a) * 0.17);
      }
      const { poly } = recenter(convexHull(pts));
      const fx = g.scratchFx;
      fx.reset();
      fx.v[FUNGUS] = 0.2;
      fx.strain = AMADOU;
      fx.v[FIRE] = Math.min(1, o.fx.v[FIRE]!);
      g.createObj('amadou', poly, o.x + side * (o.radius * 0.7 + 0.15), o.y + o.radius * 0.2, 0, 'bracket', { vx: side * 1.5, vy: 1, w: side * 3, fx });
    }
    g.sound('wood', o.x, 0.4);
  }

  // ------------------------------------------------------------------ rhizomorphs

  private growLink(o: Obj): void {
    const g = this.g;
    this.buf.length = 0;
    g.near(o.x, o.y, 2.6, this.buf);
    let best: Obj | null = null, bd = Infinity;
    for (const h of this.buf) {
      if (h.kind !== 'obj' || h === o || !h.alive || h.links >= 3 || h.heldBy) continue;
      if (this.linked(o, h)) continue;
      const d = Math.hypot(h.x - o.x, h.y - o.y) - h.radius - o.radius;
      if (d < bd && d < 1.8) {
        bd = d;
        best = h;
      }
    }
    if (best) this.link(o, best);
    else {
      const gy = g.terrain.groundAt(o.x);
      if (o.y - gy < 3.5 && !this.linked(o, null)) this.link(o, null);
    }
  }

  private linked(a: Obj, b: Obj | null): boolean {
    for (const l of this.links) if (l.alive && ((l.a === a && l.b === b) || (l.a === b && l.b === a))) return true;
    return false;
  }

  link(a: Obj, b: Obj | null): Link | null {
    const g = this.g;
    if (this.links.length >= LINK_CAP) return null;
    let joint: RAPIER.ImpulseJoint;
    let gx = 0, gy = 0;
    if (b) {
      const len = Math.max(0.3, Math.hypot(b.x - a.x, b.y - a.y) * 1.05);
      joint = g.world.createImpulseJoint(RAPIER.JointData.rope(len, { x: 0, y: 0 }, { x: 0, y: 0 }), a.body, b.body, true);
      b.links++;
    } else {
      gx = a.x + g.rng.range(-0.3, 0.3);
      gy = g.terrain.groundAt(gx);
      const len = Math.max(0.4, (a.y - gy) * 1.1);
      joint = g.world.createImpulseJoint(RAPIER.JointData.rope(len, { x: 0, y: 0 }, { x: gx, y: gy }), a.body, g.groundBody, true);
    }
    a.links++;
    const l: Link = { a, b, joint, gx, gy, alive: true };
    this.links.push(l);
    g.sound('crumble', a.x, 0.25);
    return l;
  }

  private cut(l: Link): void {
    if (!l.alive) return;
    l.alive = false;
    // Rapier already removed the joint if one of the bodies was removed
    if (l.a.alive && (!l.b || l.b.alive)) this.g.world.removeImpulseJoint(l.joint, true);
    l.a.links = Math.max(0, l.a.links - 1);
    if (l.b) l.b.links = Math.max(0, l.b.links - 1);
  }

  /** Objects linked to `h` (for the electric flood fill). */
  partners(h: Hashed, out: Hashed[]): void {
    if (h.kind !== 'obj' || h.links === 0) return;
    for (const l of this.links) {
      if (!l.alive) continue;
      if (l.a === h && l.b) out.push(l.b);
      else if (l.b === h) out.push(l.a);
    }
  }

  /** 10 Hz: links carry fire and fungus, burn through, die with their objects. */
  linksTick(dt: number): void {
    if (this.links.length === 0) return;
    const g = this.g;
    for (const l of this.links) {
      if (!l.alive) continue;
      if (!l.a.alive || (l.b && !l.b.alive)) {
        this.cut(l);
        continue;
      }
      const fa = l.a.fx.v[FIRE]!, fb = l.b ? l.b.fx.v[FIRE]! : g.ground.ember[g.ground.cell(l.gx)]!;
      if (fa > 0.65 || fb > 0.65) {
        // the rhizomorph burns through (and passes the fire on)
        if (l.b) {
          addEffect(l.b.fx, l.b.mat, FIRE, fa * 0.3);
          addEffect(l.a.fx, l.a.mat, FIRE, fb * 0.3);
        }
        this.cut(l);
        continue;
      }
      if (l.b) {
        if (fa > 0.3) addEffect(l.b.fx, l.b.mat, FIRE, 0.06 * dt * 10 * fa);
        if (fb > 0.3) addEffect(l.a.fx, l.a.mat, FIRE, 0.06 * dt * 10 * fb);
        if (l.a.fx.v[FUNGUS]! > 0.4) this.infect(l.b.fx, l.b.mat, ARMILLAIRE, 0.02);
        if (l.b.fx.v[FUNGUS]! > 0.4) this.infect(l.a.fx, l.a.mat, ARMILLAIRE, 0.02);
        if (l.a.fx.v[ELEC]! > 0.3) l.b.fx.v[ELEC] = Math.max(l.b.fx.v[ELEC]!, l.a.fx.v[ELEC]! * 0.7);
        if (l.b.fx.v[ELEC]! > 0.3) l.a.fx.v[ELEC] = Math.max(l.a.fx.v[ELEC]!, l.b.fx.v[ELEC]! * 0.7);
      } else {
        g.ground.addMyc(l.gx - 0.3, l.gx + 0.3, ARMILLAIRE, 0.01);
      }
    }
    if (this.links.some((l) => !l.alive)) this.links = this.links.filter((l) => l.alive);
  }

  clear(): void {
    this.links.length = 0;
  }
}

void STRAINS;
void MATERIALS;
