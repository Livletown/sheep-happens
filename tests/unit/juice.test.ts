import { describe, it, expect, beforeAll } from 'vitest';
import { Game, initPhysics } from '../../src/game';
import { Combos, Chaos, Shake, Popups, SoundQueue } from '../../src/fx/juice';
import { Particles } from '../../src/fx/particles';
import { Quality } from '../../src/diagnostics/quality';

beforeAll(async () => {
  await initPhysics();
});

describe('combos and chaos meter', () => {
  it('SHEEP x3! for three sheep within the combo window', () => {
    const c = new Combos();
    expect(c.kill('sheep')).toBeNull();
    expect(c.kill('sheep')).toBe('SHEEP ×2!');
    expect(c.kill('sheep')).toBe('SHEEP ×3!');
    c.update(5);
    expect(c.kill('sheep')).toBeNull();
    expect(c.kill('cow')).toBeNull();
  });
  it('chaos meter counts destruction and cools down', () => {
    const ch = new Chaos();
    expect(ch.label).toBe('CALM');
    ch.add(50);
    expect(ch.score).toBe(50);
    expect(ch.label).toBe('MAYHEM');
    ch.update(10);
    expect(ch.heat).toBeLessThan(50);
    expect(ch.score).toBe(50);
  });
  it('killing three sheep in quick succession in the game shows the combo pop-up', () => {
    const g = new Game({ seed: 3, creatures: false, structures: false });
    const ids = [20, 22, 24].map((x) => g.creatures.spawn('sheep', x, 0)!);
    for (let i = 0; i < 20; i++) g.step();
    for (const s of ids) g.creatures.forceKill(s, 'impact');
    expect(g.popups.list.some((p) => p.active && p.text === 'SHEEP ×3!')).toBe(true);
    expect(g.chaos.score).toBeGreaterThanOrEqual(30);
    g.destroy();
  });
});

describe('screen shake and hit-stop', () => {
  it('shake scales with impact size and decays', () => {
    const a = new Shake(), b = new Shake();
    a.add(0.2);
    b.add(0.8);
    const oa = { x: 0, y: 0 }, ob = { x: 0, y: 0 };
    let ma = 0, mb = 0;
    for (let t = 0; t < 0.2; t += 0.01) {
      a.offset(t, oa);
      b.offset(t, ob);
      ma = Math.max(ma, Math.hypot(oa.x, oa.y));
      mb = Math.max(mb, Math.hypot(ob.x, ob.y));
    }
    expect(mb).toBeGreaterThan(ma * 4);
    b.update(2);
    expect(b.trauma).toBe(0);
  });
  it('a big explosion near the player triggers a 40 ms hit-stop, unless the frame rate is low', () => {
    const g = new Game({ seed: 3, creatures: false, structures: false });
    g.explode(g.player.x + 3, g.player.y, 1, 4.2);
    expect(g.hitStop).toBeCloseTo(0.04);
    g.destroy();
    const q = new Quality();
    for (let i = 0; i < 200; i++) q.update(40);
    expect(q.struggling).toBe(true);
    const h = new Game({ seed: 3, creatures: false, structures: false, quality: q });
    h.explode(h.player.x + 3, h.player.y, 1, 4.2);
    expect(h.hitStop).toBe(0);
    h.destroy();
  });
});

describe('pools', () => {
  it('particles: fixed capacity, budget respected, no growth', () => {
    const p = new Particles(500);
    p.setBudget(0.5);
    for (let i = 0; i < 2000; i++) p.emit(0, 0, 0, 1, 1, 1, 0.1, 0);
    expect(p.n).toBe(250);
    for (let i = 0; i < 200; i++) p.update(1 / 60, () => -100);
    expect(p.n).toBe(0);
  });
  it('popups pool reuses slots', () => {
    const p = new Popups(4);
    for (let i = 0; i < 20; i++) p.add('X' + i, 0, 0);
    expect(p.list.length).toBe(4);
    expect(p.activeCount).toBe(4);
  });
  it('sound queue is bounded', () => {
    const q = new SoundQueue();
    for (let i = 0; i < 500; i++) q.push('pop', 0, 1);
    expect(q.n).toBe(q.cap);
    q.clear();
    expect(q.n).toBe(0);
  });
});
