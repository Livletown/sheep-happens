/**
 * Things to do besides wrecking the place at random:
 * - odd jobs: now and then a villager near the wizard has a "!" over his head; walk up to him and
 *   he asks for something silly (smash 4 bins, wreck his neighbour's car, freeze the fountain...);
 *   do it and he pays in coins;
 * - rampages: a red skull token lies somewhere in each section; touch it and you have 45 s to
 *   break / kill 20 things;
 * - money (coins from cash machines, the bank vault, jobs, rampages) can bribe the police.
 * Counters come from Game.stats (breaks, deaths, broken things by tag).
 */
import { SECTIONS } from '../data/sections';
import type { Creature } from './types';
import type { Game } from '../game';

export interface JobDef {
  id: string;
  text: string;
  target: number;
  reward: number;
  /** current count (the job's progress is the increase since it started) */
  count(g: Game): number;
}

const tag = (t: string) => (g: Game) => g.stats.brokenTags[t] ?? 0;
const scenery = (kind: string, test: (it: { frost: number; burnt: number; rot: number }) => boolean) => (g: Game) =>
  g.backdrop.items.filter((i) => i.kind === kind && test(i)).length;

export const JOBS: readonly JobDef[] = [
  { id: 'bins', text: 'The bins here are an eyesore. Knock over 4 of them.', target: 4, reward: 60, count: tag('bin') },
  { id: 'car', text: "My neighbour's car. I never want to see it again.", target: 1, reward: 80, count: tag('car') },
  { id: 'gnomes', text: 'The gnomes are watching me. Smash 3 gnomes.', target: 3, reward: 70, count: tag('gnome') },
  { id: 'melons', text: 'Splat 3 watermelons. For science.', target: 3, reward: 50, count: tag('melon') },
  { id: 'atm', text: 'Crack a cash machine. Keep the change.', target: 1, reward: 40, count: tag('atm') },
  { id: 'gas', text: 'Blow up a gas cylinder. From a distance, please.', target: 1, reward: 90, count: tag('gas') },
  { id: 'fountain', text: "It's too hot. Freeze the fountain!", target: 1, reward: 60, count: scenery('fountain', (i) => i.frost > 0.6) },
  { id: 'haystack', text: "Burn a haystack. Don't ask why.", target: 1, reward: 60, count: scenery('haystack', (i) => i.burnt > 0.8) },
  { id: 'rot', text: 'My landlord deserves it: make a building rot.', target: 1, reward: 90, count: scenery('building', (i) => i.rot > 0.4) },
  { id: 'stars', text: "Show those cops who's boss: get 3 stars.", target: 1, reward: 100, count: (g) => (g.wanted.stars >= 3 ? 1 : 0) },
];

export const RAMPAGE_TIME = 45;
export const RAMPAGE_TARGET = 20;
export const RAMPAGE_REWARD = 300;

export interface Rampage {
  x: number;
  y: number;
  taken: boolean;
}

export class Jobs {
  /** the villager offering a job (a "!" over his head) */
  giver: Creature | null = null;
  active: JobDef | null = null;
  private start = 0;
  done = 0;
  private nextT = 20;
  readonly tokens: Rampage[] = [];
  rampageT = 0;
  private rampageStart = 0;
  rampages = 0;

  constructor(private g: Game) {
    // one rampage skull per section (not right at the start)
    const R = g.rng;
    for (const sec of SECTIONS) {
      const x = R.range(sec.x0 + 15, sec.x1 - 8);
      this.tokens.push({ x, y: g.terrain.groundAt(x) + 0.7, taken: false });
    }
  }

  get progress(): number {
    return this.active ? Math.max(0, this.active.count(this.g) - this.start) : 0;
  }
  get rampageCount(): number {
    return this.g.stats.breaks + this.g.stats.deaths - this.rampageStart;
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, p = g.player;
    // a job offer
    if (!this.active) {
      if (this.giver && (!this.giver.alive || this.giver.dead || Math.abs(this.giver.x - p.x) > 30)) this.giver = null;
      this.nextT -= dt;
      if (!this.giver && this.nextT <= 0) {
        this.nextT = 15;
        this.giver = g.creatures.list.find((c) => c.alive && !c.dead && c.type === 'villager' && c.state === 'wander' && Math.abs(c.x - p.x) < 14 && Math.abs(c.x - p.x) > 3) ?? null;
      }
      if (this.giver && !p.dead && Math.abs(this.giver.x - p.x) < 1.6 && Math.abs(this.giver.y - p.y) < 1.6) {
        const def = JOBS[g.rng.int(0, JOBS.length - 1)]!;
        this.active = def;
        this.start = def.count(g);
        g.popups.add(def.text, this.giver.x, this.giver.y + 1.6, '#fff4c2', 0.55, 5, 'job');
        g.sound('waaah', this.giver.x, 0.4);
        this.giver = null;
      }
    } else if (this.progress >= this.active.target) {
      g.things.money += this.active.reward;
      g.things.coins(p.x, p.y + 1.5, 6);
      g.popups.add('JOB DONE! +$' + this.active.reward, p.x, p.y + 2, '#ffd166', 1.1, 2, 'job');
      g.chaos.add(10);
      this.active = null;
      this.done++;
      this.nextT = 25;
    }
    // rampage
    for (const t of this.tokens) {
      if (t.taken || this.rampageT > 0 || p.dead) continue;
      if (Math.abs(p.x - t.x) < 0.9 && Math.abs(p.y - t.y) < 1.6) {
        t.taken = true;
        this.rampageT = RAMPAGE_TIME;
        this.rampageStart = g.stats.breaks + g.stats.deaths;
        g.popups.add('RAMPAGE! Wreck ' + RAMPAGE_TARGET + ' things in ' + RAMPAGE_TIME + ' s!', p.x, p.y + 2, '#ff6b6b', 0.9, 3, 'rampage');
        g.sound('horn', p.x, 0.8);
      }
    }
    if (this.rampageT > 0) {
      this.rampageT -= dt;
      if (this.rampageCount >= RAMPAGE_TARGET) {
        this.rampageT = 0;
        this.rampages++;
        g.things.money += RAMPAGE_REWARD;
        g.things.coins(p.x, p.y + 1.5, 10);
        g.popups.add('RAMPAGE COMPLETE! +$' + RAMPAGE_REWARD, p.x, p.y + 2, '#ffd166', 1.2, 2.5, 'rampage');
      } else if (this.rampageT <= 0) {
        g.popups.add('RAMPAGE FAILED', p.x, p.y + 2, '#9a9590', 1, 2, 'rampage');
      }
    }
  }

  /** Pay the police to forget you: $100 per star. */
  bribe(): boolean {
    const g = this.g, cost = this.bribeCost;
    if (cost <= 0 || g.things.money < cost) return false;
    g.things.money -= cost;
    g.wanted.forgive(0);
    g.popups.add('"We never saw you."', g.player.x, g.player.y + 2, '#9fc3ff', 0.9, 2, 'bribe');
    return true;
  }
  get bribeCost(): number {
    return this.g.wanted.stars * 100;
  }
}
