/**
 * Long trips. Only the alive area (the loaded sections around the wizard) is simulated, but the
 * police and the workers come from their own buildings, which may be far away. Instead of walking
 * them through sections that don't exist, a trip waits for the time the journey would take (the
 * distance from their door at their hurrying pace, or by squad car), then they appear where they
 * would come in: at the edge of the alive area on their building's side (or, from a squad car,
 * just off screen), as if they had come all the way.
 */
import { roomAt } from '../core/world';
import { CREATURES } from '../data/creatures';
import type { CreatureType } from './types';
import type { Game } from '../game';

/** a squad car's average speed through the streets (m/s) */
export const CAR_SPEED = 14;
/** the shortest trip (s) */
export const MIN_TRIP = 2;

export interface Trip {
  type: CreatureType;
  /** where they set off from (their building's door) */
  fromX: number;
  /** seconds left */
  t: number;
  /** what they shout when they arrive */
  line: string;
  car: boolean;
}

export class Travel {
  readonly trips: Trip[] = [];
  arrivals = 0;

  constructor(private g: Game) {}

  /** How many of these are on their way. */
  coming(type: CreatureType): number {
    let n = 0;
    for (const t of this.trips) if (t.type === type) n++;
    return n;
  }

  /** How long the trip from x would take (s). */
  duration(type: CreatureType, fromX: number, car: boolean): number {
    const g = this.g;
    const to = car ? g.player.x : g.sections.aliveEdge(fromX);
    const speed = car ? CAR_SPEED : CREATURES[type].fleeSpeed;
    return Math.max(MIN_TRIP, Math.abs(fromX - to) / Math.max(0.5, speed));
  }

  /** Send someone on the way. */
  send(type: CreatureType, fromX: number, line: string, car = false): Trip {
    const trip: Trip = { type, fromX, t: this.duration(type, fromX, car), line, car };
    this.trips.push(trip);
    return trip;
  }

  /** Call off the trips of this type (all of them, or the extra ones beyond `keep`). */
  cancel(type: CreatureType, keep = 0): void {
    let n = 0;
    for (let i = 0; i < this.trips.length; i++) {
      if (this.trips[i]!.type !== type) continue;
      if (n++ < keep) continue;
      this.trips.splice(i--, 1);
    }
  }

  /** 10 Hz: the ones who got here come in (not while the wizard is indoors: they wait at the door). */
  tick(dt: number): void {
    const g = this.g, p = g.player;
    const indoors = roomAt(p.x) >= 0;
    for (let i = 0; i < this.trips.length; i++) {
      const t = this.trips[i]!;
      t.t -= dt;
      if (t.t > 0 || indoors) continue;
      let x: number, dir: number;
      if (t.car) {
        const o = g.creatures.offScreen();
        x = o.x;
        dir = o.dir;
      } else {
        x = g.sections.aliveEdge(t.fromX);
        dir = x < p.x ? 1 : -1;
      }
      const c = g.creatures.spawn(t.type, x, dir);
      if (!c) continue; // no room right now: next time
      this.trips.splice(i--, 1);
      this.arrivals++;
      if (t.line) g.popups.add(t.line, c.x, c.y + 1.4, t.type === 'police' ? '#9fc3ff' : '#fff4c2', 0.8, 1.1);
      if (t.type === 'police') g.sound('hey', c.x, 0.9);
    }
  }
}
