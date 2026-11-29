/** Screen shake, combo pop-ups, chaos meter and the sound event queue. */
import type { CreatureType } from '../entities/types';

export class Shake {
  trauma = 0;
  add(a: number): void {
    this.trauma = Math.min(1, this.trauma + a);
  }
  update(dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
  }
  /** Offset in metres. */
  offset(t: number, out: { x: number; y: number }): void {
    const s = this.trauma * this.trauma * 0.55;
    out.x = s * (Math.sin(t * 71.3) * 0.6 + Math.sin(t * 113.7) * 0.4);
    out.y = s * (Math.sin(t * 89.1 + 1.3) * 0.6 + Math.sin(t * 131.9) * 0.4);
  }
}

export interface Popup {
  text: string;
  x: number;
  y: number;
  life: number;
  max: number;
  color: string;
  size: number;
  active: boolean;
  key: string;
}

export class Popups {
  readonly list: Popup[] = [];
  constructor(cap = 10) {
    for (let i = 0; i < cap; i++) this.list.push({ text: '', x: 0, y: 0, life: 0, max: 1, color: '#fff', size: 1, active: false, key: '' });
  }
  /** Add a pop-up; with a `key`, an active pop-up with the same key is updated in place (combos). */
  add(text: string, x: number, y: number, color = '#ffffff', size = 1, life = 1.3, key = ''): void {
    let slot = key ? this.list.find((p) => p.active && p.key === key) : undefined;
    if (!slot) slot = this.list.find((p) => !p.active);
    if (!slot) {
      slot = this.list.reduce((a, b) => (a.life < b.life ? a : b));
    }
    slot.text = text;
    slot.x = x;
    slot.y = y;
    slot.life = life;
    slot.max = life;
    slot.color = color;
    slot.size = size;
    slot.active = true;
    slot.key = key;
  }
  update(dt: number): void {
    for (const p of this.list) {
      if (!p.active) continue;
      p.life -= dt;
      p.y += dt * 0.8;
      if (p.life <= 0) p.active = false;
    }
  }
  get activeCount(): number {
    let n = 0;
    for (const p of this.list) if (p.active) n++;
    return n;
  }
}

const NAMES: Record<CreatureType, string> = { villager: 'VILLAGER', sheep: 'SHEEP', chicken: 'CHICKEN', cow: 'COW', police: 'POLICEMAN', firefighter: 'FIREFIGHTER', exterminator: 'EXTERMINATOR', builder: 'BUILDER', undertaker: 'UNDERTAKER' };

export class Combos {
  private counts: Record<CreatureType, number> = { villager: 0, sheep: 0, chicken: 0, cow: 0, police: 0, firefighter: 0, exterminator: 0, builder: 0, undertaker: 0 };
  private timers: Record<CreatureType, number> = { villager: 0, sheep: 0, chicken: 0, cow: 0, police: 0, firefighter: 0, exterminator: 0, builder: 0, undertaker: 0 };
  chainId = 0;
  chainCount = 0;
  chainShown = -1;
  window = 3;
  /** Returns combo text if this kill makes a combo. */
  kill(t: CreatureType): string | null {
    this.counts[t] = this.timers[t] > 0 ? this.counts[t] + 1 : 1;
    this.timers[t] = this.window;
    return this.counts[t] >= 2 ? `${NAMES[t]} ×${this.counts[t]}!` : null;
  }
  update(dt: number): void {
    for (const k of Object.keys(this.timers) as CreatureType[]) if (this.timers[k] > 0) this.timers[k] -= dt;
  }
}

export class Chaos {
  score = 0;
  heat = 0; // recent destruction rate (decays)
  add(n: number): void {
    this.score += n;
    this.heat = Math.min(100, this.heat + n);
  }
  update(dt: number): void {
    this.heat = Math.max(0, this.heat - dt * 6);
  }
  get label(): string {
    const h = this.heat;
    return h > 70 ? 'APOCALYPSE' : h > 40 ? 'MAYHEM' : h > 15 ? 'CHAOS' : h > 3 ? 'MISCHIEF' : 'CALM';
  }
}

export type SoundName =
  | 'explosion' | 'glass' | 'wood' | 'stone' | 'metal' | 'soft' | 'bleat' | 'cluck' | 'moo' | 'waaah'
  | 'toot' | 'sizzle' | 'zap' | 'splash' | 'throw' | 'hammer' | 'whoosh' | 'pop' | 'bounce' | 'grab' | 'fling' | 'spore' | 'freeze' | 'scream'
  | 'gunshot' | 'rifle' | 'rocket' | 'laser' | 'hey' | 'moan' | 'blub' | 'slash' | 'clang' | 'foom' | 'taser' | 'tweet' | 'crumble' | 'shriek' | 'crackle' | 'squeak' | 'piano' | 'kaching' | 'buzz' | 'engine' | 'horn';

/** Ring buffer of sound events consumed by the audio layer (no allocation). */
export class SoundQueue {
  readonly cap = 48;
  names: SoundName[] = new Array<SoundName>(48).fill('pop');
  xs = new Float32Array(48);
  vols = new Float32Array(48);
  n = 0;
  total = 0;
  push(name: SoundName, x: number, vol = 1): void {
    if (this.n >= this.cap) return;
    this.names[this.n] = name;
    this.xs[this.n] = x;
    this.vols[this.n] = vol;
    this.n++;
    this.total++;
  }
  clear(): void {
    this.n = 0;
  }
}
