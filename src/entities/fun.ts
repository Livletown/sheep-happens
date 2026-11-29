/**
 * The silly things and the secrets.
 * Funny objects (tags): rubber ducks (QUACK), inflatable flamingos and fire extinguishers that go
 * zooming around when punctured (the extinguisher sprays water as it goes), vending machines (cans
 * and coins), the jukebox (DISCO for a while: coloured lights, disco music), piñatas (confetti,
 * coins), cuckoo clocks, arcade cabinets (GAME OVER), the sewer gator, the big red button, the red
 * book, the golden mushroom, the gnome king.
 * Secrets (SECRETS): found once each, counted in the journal.
 */
import { WET } from '../data/effects';
import { roomAt, sameRegion } from '../core/world';
import { rectPoly } from '../fracture/geometry';
import { color, P_CONFETTI, P_SPARK, P_DROP, P_RING } from '../fx/particles';
import type { Obj } from './types';
import type { Game } from '../game';

export interface SecretDef {
  id: string;
  name: string;
  hint: string;
}

export const SECRETS: readonly SecretDef[] = [
  { id: 'golden', name: 'The Golden Mushroom', hint: 'Something has shone at the top of the harbour for a hundred years.' },
  { id: 'gator', name: 'The Sewer Legend', hint: 'Deep under the outfall, something sleeps.' },
  { id: 'button', name: 'Do Not Press', hint: 'Three levels under the woods. Big. Red.' },
  { id: 'ghost', name: 'Night Visitor', hint: 'An attic in the suburbs. Only after dark.' },
  { id: 'gnomeking', name: 'Long Live the King', hint: 'How many garden gnomes is too many garden gnomes?' },
  { id: 'sheep', name: 'Sheep Happens', hint: 'Sheep were not meant to fly. Teach one.' },
  { id: 'arcade', name: 'Game Over', hint: 'Every machine in the arcade, game over.' },
  { id: 'library', name: 'Forbidden Reading', hint: 'One book in the library is not like the others.' },
  { id: 'mayor', name: 'Politics', hint: 'Hear the mayor out. All of it.' },
];

/** how long a punctured flamingo / extinguisher zooms around (s) */
export const ZOOM_T = 3.5;
/** disco after the jukebox breaks (s) */
export const DISCO_T = 20;
/** garden gnomes broken before their king shows up */
export const GNOME_KING_AT = 10;

interface Zoomer {
  o: Obj;
  t: number;
  sprayT: number;
}

export class Fun {
  readonly secrets = new Set<string>();
  readonly zoomers: Zoomer[] = [];
  discoT = 0;
  /** the bunker's launch sequence (alarm), then fireworks over the street */
  alarmT = 0;
  showT = 0;
  private countT = 0;
  private gatorT = 0;
  private kingDone = false;
  ghostVisible = false;
  private replicaSeen = false;
  private ghostHint = false;
  /** secrets found this session (for the HUD flash) */
  lastSecretT = 99;

  constructor(private g: Game) {}

  /** A secret, found once. */
  found(id: string): boolean {
    if (this.secrets.has(id)) return false;
    const def = SECRETS.find((s) => s.id === id);
    if (!def) return false;
    this.secrets.add(id);
    const g = this.g, p = g.player;
    this.lastSecretT = 0;
    g.popups.add('★ SECRET ★', p.x, p.y + 2.6, '#ffe066', 1.1, 2, 'secret');
    g.dialog.say('★ Secret found (' + this.secrets.size + ' / ' + SECRETS.length + ')', def.name);
    g.sound('kaching', p.x, 1);
    g.chaos.add(10);
    return true;
  }

  /** Called when a tagged object breaks. Returns true if it must not break now. */
  onBreak(o: Obj): boolean {
    const g = this.g, R = g.rng, P = g.particles;
    switch (o.tag) {
      case 'flamingo':
      case 'extinguisher':
        if (o.fx.exploded) return false;
        // punctured: off it goes
        o.fx.exploded = true;
        this.zoomers.push({ o, t: ZOOM_T, sprayT: 0 });
        g.popups.add(o.tag === 'flamingo' ? 'PFFFFFFT!' : 'FSSSHHHH!', o.x, o.y + 0.8, o.tag === 'flamingo' ? '#ff8fb8' : '#ffffff', 0.8, 1);
        g.sound('whoosh', o.x, 0.8);
        return true;
      case 'duck':
        g.popups.add(R.pick(['QUACK!', 'QUAAAACK!', 'quack?']), o.x, o.y + 0.7, '#ffd84a', 0.7, 0.9);
        g.sound('squeak', o.x, 0.9);
        return false;
      case 'vending': {
        for (let k = 0; k < 5; k++) {
          const c = g.createObj('metal', rectPoly(0.14, 0.24), o.x + R.range(-0.3, 0.3), o.y + R.range(0, 0.6), R.range(0, 3), 'can', { vx: R.range(-5, 5), vy: R.range(2, 6) });
          void c;
        }
        g.things.coins(o.x, o.y + 0.5, 4);
        g.popups.add('CLUNK! CLUNK!', o.x, o.y + 1.2, '#ff6b6b', 0.8, 1);
        return false;
      }
      case 'jukebox':
        this.discoT = DISCO_T;
        g.popups.add('♪ DISCO! ♪', o.x, o.y + 1.4, '#ff4fa3', 1.3, 2);
        g.sound('piano', o.x, 1);
        return false;
      case 'pinata':
        for (let k = 0; k < 40; k++) {
          const a = R.range(0, Math.PI * 2), sp = R.range(2, 7);
          P.emit(P_CONFETTI, o.x, o.y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + 2, R.range(1.5, 2.5), 0.06, color(R.pick(['#ff4fa3', '#ffd166', '#4fc3f7', '#8bc34a', '#ff7043'])), -8, 0.3, R.range(0, 3), R.range(-10, 10));
        }
        g.things.coins(o.x, o.y + 0.3, 8);
        g.popups.add('¡FIESTA!', o.x, o.y + 1.2, '#ffd166', 1.1, 1.3);
        g.sound('pop', o.x, 1);
        return false;
      case 'cuckoo':
        g.popups.add('CUCKOO! CUCKOO!', o.x, o.y + 0.9, '#fffaf0', 0.8, 1.2);
        g.sound('tweet', o.x, 1);
        return false;
      case 'arcade': {
        g.popups.add('GAME OVER', o.x, o.y + 1.4, '#7CFC00', 1, 1.4);
        g.sound('toot', o.x, 0.8);
        if ((g.stats.brokenTags.arcade ?? 0) >= 3) this.found('arcade');
        return false;
      }
      case 'redbook':
        g.stealth.draughts += 2;
        g.dialog.say('The red book', 'The pages whisper... two vanishing draughts fall out! (Use VANISH when the police are after you.)');
        this.found('library');
        return false;
      case 'button':
        if (this.alarmT <= 0 && !this.secrets.has('button')) {
          this.alarmT = 4.5;
          this.countT = 0;
          g.popups.add('LAUNCH SEQUENCE INITIATED', o.x, o.y + 1.6, '#ff3b30', 1.1, 2, 'alarm');
          g.sound('horn', o.x, 1);
        }
        return false;
      case 'gnomeking':
        g.things.coins(o.x, o.y + 1, 30);
        g.popups.add('THE KING IS DEAD!', o.x, o.y + 2, '#ffffff', 1.3, 2);
        g.sound('squeak', o.x, 1);
        return false;
      case 'ammobox': {
        const it = g.supplies.ammoDrop();
        if (it) g.pickups.add(it, o.x, o.y + 0.3);
        else g.things.coins(o.x, o.y + 0.3, 3);
        return false;
      }
      case 'replica':
        if (!this.replicaSeen) {
          this.replicaSeen = true;
          g.dialog.say('The museum plaque', 'A plastic replica! "The real sword is stuck in a stone in the Whispering Woods."');
        }
        return false;
      case 'swordstone':
        g.popups.add('The stone cracks... the sword is free!', o.x, o.y + 1.4, '#ffe066', 0.8, 2.5);
        g.sound('stone', o.x, 1);
        return false;
      case 'gator':
        g.popups.add('IT WAS A RUBBER ONE?!', o.x, o.y + 1, '#8bc34a', 0.9, 1.6);
        return false;
    }
    return false;
  }

  /** Every step: zooming things. */
  step(dt: number): void {
    const g = this.g, R = g.rng, P = g.particles;
    if (this.discoT > 0) this.discoT -= dt;
    for (let i = this.zoomers.length - 1; i >= 0; i--) {
      const z = this.zoomers[i]!, o = z.o;
      if (!o.alive) {
        this.zoomers.splice(i, 1);
        continue;
      }
      z.t -= dt;
      const m = o.body.mass(), a = o.body.rotation() + Math.PI / 2;
      // thrust out of its "valve", plus a wild wobble
      o.body.applyImpulse({ x: Math.cos(a) * 16 * m * dt, y: (Math.sin(a) * 16 + 9.8) * m * dt * 0.95 }, true);
      o.body.applyTorqueImpulse(R.range(-1, 1) * m * 0.6 * dt, true);
      const ex = o.x - Math.cos(a) * 0.3, ey = o.y - Math.sin(a) * 0.3;
      if (o.tag === 'extinguisher') {
        P.emit(P_DROP, ex, ey, -Math.cos(a) * 4 + R.range(-1, 1), -Math.sin(a) * 4 + R.range(-1, 1), 0.6, 0.08, color('#e8f4ff'), -6, 0.4);
        z.sprayT -= dt;
        if (z.sprayT <= 0) {
          z.sprayT = 0.9;
          g.spawnZone(WET, ex, Math.max(ey, g.terrain.groundAt(ex) + 0.3), 3);
        }
      } else P.emit(P_CONFETTI, ex, ey, -Math.cos(a) * 2, -Math.sin(a) * 2, 0.5, 0.05, color('#ff8fb8'), -4, 0.4);
      if (z.t <= 0) {
        this.zoomers.splice(i, 1);
        if (o.tag === 'flamingo') {
          g.popups.add('pop.', o.x, o.y + 0.6, '#ff8fb8', 0.6, 0.8);
          g.requestBreak(o, o.x, o.y, 3);
        }
      }
    }
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, p = g.player, R = g.rng, P = g.particles;
    if (this.lastSecretT < 99) this.lastSecretT += dt;
    const pr = roomAt(p.x);
    // the golden mushroom; the sewer gator
    this.gatorT -= dt;
    for (const o of g.objs) {
      if (!o.alive) continue;
      if (o.tag === 'golden' && Math.hypot(o.x - p.x, o.y - p.y) < 1.2 && !p.dead) {
        g.removeObj(o);
        p.golden = true;
        g.dialog.say('✨ The Golden Mushroom', 'Your hat will never be the same.');
        g.sound('kaching', p.x, 1);
        this.found('golden');
      } else if (o.tag === 'gator' && !p.dead && sameRegion(o.x, p.x) && Math.abs(o.x - p.x) < 6) {
        if (this.found('gator')) g.popups.add('IT IS REAL!!', o.x, o.y + 1.2, '#8bc34a', 1.2, 1.6);
        if (this.gatorT <= 0) {
          // it lunges at him
          this.gatorT = 2.4;
          const m = o.body.mass(), d = Math.sign(p.x - o.x) || 1;
          o.body.applyImpulse({ x: d * 8 * m, y: 3 * m }, true);
          g.sound('slash', o.x, 0.7);
        }
        // its jaws reach him (measured from the end of its body) just after a lunge
        if (Math.abs(o.x - p.x) - o.radius * 0.9 < 0.7 && Math.abs(o.y - p.y) < 1.4 && this.gatorT > 1.5) {
          this.gatorT = 1.4;
          p.hurt(22, 'eaten');
          g.popups.add('CHOMP!', p.x, p.y + 1.4, '#8bc34a', 1, 1);
        }
      }
    }
    // the haunted attic at night
    const hb = pr >= 0 ? g.rooms.building(pr) : null;
    const attic = !!hb && hb.bid === 'haunted' && g.rooms.storey(pr) === 1;
    this.ghostVisible = attic && g.daylight < 0.35;
    if (this.ghostVisible && this.found('ghost')) {
      g.popups.add('BOOOOOO!', p.x + 3, p.y + 2, '#e8f4ff', 1.4, 2);
      g.sound('moan', p.x, 1);
    } else if (attic && !this.ghostVisible && !this.ghostHint) {
      this.ghostHint = true;
      g.dialog.say('The attic', 'It is quiet up here. Too quiet. Come back at night.');
    }
    // the gnome king
    if (!this.kingDone && (g.stats.brokenTags.gnome ?? 0) >= GNOME_KING_AT && pr < 0) {
      this.kingDone = true;
      const x = p.x + (p.facing || 1) * 6;
      const k = g.createObj('stone', rectPoly(1.1, 1.9), x, g.terrain.groundAt(x) + 1.2, 0, 'gnomeking', { structure: true });
      if (k) g.dialog.say('The Gnome King', 'I AM THE GNOME KING. You broke ten of my subjects. YOU MONSTER.');
      g.sound('squeak', x, 1);
      this.found('gnomeking');
    }
    // a sheep flung high into the sky
    if (!this.secrets.has('sheep')) {
      for (const c of g.creatures.list) {
        if (c.alive && c.type === 'sheep' && c.y > g.terrain.groundAt(c.x) + 20) {
          g.popups.add('SHEEP HAPPENS', c.x, c.y + 1, '#ffffff', 1.3, 2.5);
          this.found('sheep');
          break;
        }
      }
    }
    // the big red button: a countdown... then a party
    if (this.alarmT > 0) {
      this.alarmT -= dt;
      this.countT -= dt;
      if (this.countT <= 0 && this.alarmT > 0.5) {
        this.countT = 1;
        g.popups.add(String(Math.ceil(this.alarmT - 0.5)) + '...', p.x, p.y + 2.2, '#ff3b30', 1.2, 0.9, 'count');
        g.sound('horn', p.x, 0.7);
      }
      if (this.alarmT <= 0) {
        g.popups.add('...just kidding! 🎉', p.x, p.y + 2.2, '#ffd166', 1, 3, 'count');
        g.dialog.say('The bunker', 'Launch sequence... just kidding! Go outside and look at the sky.');
        for (let k = 0; k < 60; k++) {
          const a = R.range(0, Math.PI * 2), sp = R.range(2, 8);
          P.emit(P_CONFETTI, p.x, p.y + 2, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp, R.range(1.5, 3), 0.06, color(R.pick(['#ff4fa3', '#ffd166', '#4fc3f7', '#8bc34a'])), -6, 0.3, R.range(0, 3), R.range(-10, 10));
        }
        g.sound('pop', p.x, 1);
        this.showT = 45;
        this.found('button');
      }
    }
    // fireworks over the street (when outdoors)
    if (this.showT > 0) {
      this.showT -= dt;
      if (pr < 0 && R.chance(0.35)) {
        const x = p.x + R.range(-12, 12), y = g.terrain.groundAt(p.x) + R.range(9, 14);
        const col = color(R.pick(['#ff4fa3', '#ffd166', '#4fc3f7', '#8bc34a', '#ff7043', '#ffffff']));
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2, sp = R.range(3, 5);
          P.emit(P_SPARK, x, y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.8, 1.4), 0.07, col, -3, 0.6);
        }
        P.emit(P_RING, x, y, 0, 0, 0.3, 1.5, col, 0, 0);
        g.sound('pop', x, 0.5);
      }
    }
  }
}
