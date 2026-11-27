import { describe, it, expect } from 'vitest';
import { FixedLoop } from '../../src/core/loop';
import { Rng } from '../../src/core/rng';
import { SpatialHash } from '../../src/core/spatialHash';
import { Pool } from '../../src/core/pool';
import { DT, MAX_SUBSTEPS } from '../../src/core/config';
import { Quality, LADDER } from '../../src/diagnostics/quality';
import { JumpLogic } from '../../src/entities/jump';

describe('fixed loop', () => {
  it('runs one step per 1/60 s', () => {
    const l = new FixedLoop();
    let n = 0;
    for (let i = 0; i < 60; i++) n += l.advance(1 / 60);
    expect(n).toBe(60);
  });
  it('accumulates partial frames (120 Hz display)', () => {
    const l = new FixedLoop();
    let n = 0;
    for (let i = 0; i < 120; i++) n += l.advance(1 / 120);
    expect(n).toBeGreaterThanOrEqual(59);
    expect(n).toBeLessThanOrEqual(60);
  });
  it('caps substeps and drops the remainder (no spiral of death)', () => {
    const l = new FixedLoop();
    expect(l.advance(0.2)).toBe(MAX_SUBSTEPS);
    expect(l.acc).toBe(0);
    expect(l.dropped).toBeGreaterThan(0);
    expect(l.advance(DT)).toBe(1);
  });
  it('ignores bogus frame times', () => {
    const l = new FixedLoop();
    expect(l.advance(NaN)).toBe(0);
    expect(l.advance(-1)).toBe(0);
    expect(l.advance(Infinity)).toBe(0);
  });
});

describe('rng', () => {
  it('is deterministic per seed and in [0,1)', () => {
    const a = new Rng(5), b = new Rng(5), c = new Rng(6);
    const xs = Array.from({ length: 100 }, () => a.next());
    expect(xs).toEqual(Array.from({ length: 100 }, () => b.next()));
    expect(xs).not.toEqual(Array.from({ length: 100 }, () => c.next()));
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });
  it('int covers the inclusive range', () => {
    const r = new Rng(1);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(r.int(2, 5));
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });
});

describe('spatial hash', () => {
  it('finds nearby items once each and nothing far away', () => {
    const h = new SpatialHash<{ hashStamp: number; id: number }>(2);
    const items = Array.from({ length: 50 }, (_, i) => ({ hashStamp: 0, id: i }));
    items.forEach((it, i) => h.insert(it, i * 1.0, 0, 0.6));
    const out: { hashStamp: number; id: number }[] = [];
    h.query(10, 0, 1.5, out);
    const ids = out.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(10);
    expect(ids).not.toContain(40);
    h.clear();
    out.length = 0;
    h.query(10, 0, 1.5, out);
    expect(out.length).toBe(0);
  });
});

describe('pool', () => {
  it('reuses objects and tracks live count', () => {
    let made = 0;
    const p = new Pool(() => ({ v: made++ }), (o) => (o.v = -1));
    const a = p.acquire(), b = p.acquire();
    p.release(a);
    const c = p.acquire();
    expect(c).toBe(a);
    expect(p.live).toBe(2);
    expect(p.created).toBe(2);
    void b;
  });
});

describe('jump logic', () => {
  const dt = 1 / 60;
  it('jumps immediately when grounded', () => {
    const j = new JumpLogic();
    expect(j.update(dt, true, true)).toBe(true);
  });
  it('coyote time: jump allowed up to 0.1 s after leaving the ground', () => {
    const j = new JumpLogic();
    j.update(dt, true, false);
    for (let i = 0; i < 5; i++) j.update(dt, false, false); // ~0.083 s airborne
    expect(j.update(dt, false, true)).toBe(true);
  });
  it('coyote time expires', () => {
    const j = new JumpLogic();
    j.update(dt, true, false);
    for (let i = 0; i < 9; i++) j.update(dt, false, false); // 0.15 s
    expect(j.update(dt, false, true)).toBe(false);
  });
  it('jump buffering: a press shortly before landing still jumps', () => {
    const j = new JumpLogic();
    for (let i = 0; i < 30; i++) j.update(dt, false, false);
    expect(j.update(dt, false, true)).toBe(false);
    for (let i = 0; i < 4; i++) expect(j.update(dt, false, false)).toBe(false);
    expect(j.update(dt, true, false)).toBe(true); // landed within 0.1 s
  });
  it('buffer expires', () => {
    const j = new JumpLogic();
    for (let i = 0; i < 30; i++) j.update(dt, false, false);
    j.update(dt, false, true);
    for (let i = 0; i < 10; i++) j.update(dt, false, false);
    expect(j.update(dt, true, false)).toBe(false);
  });
  it('no double jump from one press', () => {
    const j = new JumpLogic();
    expect(j.update(dt, true, true)).toBe(true);
    expect(j.update(dt, true, false)).toBe(false);
  });
});

describe('adaptive quality', () => {
  it('degrades in the specified order: particles -> fragments -> body cap -> resolution (min 0.6)', () => {
    // check the ladder itself
    let firstFrag = -1, firstCap = -1, firstRes = -1, firstPart = -1;
    LADDER.forEach((l, i) => {
      if (firstPart < 0 && l.particles < 1) firstPart = i;
      if (firstFrag < 0 && l.maxFragments < 5) firstFrag = i;
      if (firstCap < 0 && l.bodyCap < 350) firstCap = i;
      if (firstRes < 0 && l.resScale < 1) firstRes = i;
    });
    expect(firstPart).toBeLessThan(firstFrag);
    expect(firstFrag).toBeLessThan(firstCap);
    expect(firstCap).toBeLessThan(firstRes);
    expect(Math.min(...LADDER.map((l) => l.resScale))).toBe(0.6);
    // monotone
    for (let i = 1; i < LADDER.length; i++) {
      const a = LADDER[i - 1]!, b = LADDER[i]!;
      expect(b.particles <= a.particles && b.maxFragments <= a.maxFragments && b.bodyCap <= a.bodyCap && b.resScale <= a.resScale).toBe(true);
    }
  });
  it('steps down under sustained slow frames and recovers when fast', () => {
    const q = new Quality();
    for (let i = 0; i < 300; i++) q.update(40);
    expect(q.level).toBeGreaterThan(2);
    const low = q.level;
    for (let i = 0; i < 2000; i++) q.update(8);
    expect(q.level).toBeLessThan(low);
  });
  it('ignores huge frame gaps (tab switches)', () => {
    const q = new Quality();
    q.update(5000);
    expect(q.level).toBe(0);
  });
});
