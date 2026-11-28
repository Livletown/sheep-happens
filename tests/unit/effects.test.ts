import { describe, it, expect } from 'vitest';
import { EffectState, EffectEvents } from '../../src/effects/state';
import { tickEffects, addEffect, physMultipliers, physKey, fireStage, fungusStage, flammability } from '../../src/effects/tick';
import { MATERIALS } from '../../src/data/materials';
import { FIRE, FUNGUS, ACID, WET, FROZEN, ELEC, FX } from '../../src/data/effects';
import { INTERACTIONS } from '../../src/data/interactions';
import { strainDef, MERULE } from '../../src/data/fungi';

const dt = 0.1;
const run = (s: EffectState, mat: keyof typeof MATERIALS, seconds: number, area = 0.5, onEv?: (e: EffectEvents, t: number) => void) => {
  const ev = new EffectEvents();
  for (let t = 0; t < seconds; t += dt) {
    ev.reset();
    tickEffects(s, MATERIALS[mat], area, dt, ev);
    onEv?.(ev, t);
  }
};
const mul = (s: EffectState, mat: keyof typeof MATERIALS) => physMultipliers(s, MATERIALS[mat], { strength: 0, friction: 0, massMul: 0 });

describe('fire lifecycle', () => {
  it('wood: ignited -> burning -> charred -> smoulders to ash; charcoal cannot reignite', () => {
    const s = new EffectState();
    addEffect(s, MATERIALS.wood, FIRE, 0.2);
    expect(fireStage(s)).toBe('ignited');
    run(s, 'wood', 1);
    expect(fireStage(s)).toBe('burning');
    let charredAt = -1;
    run(s, 'wood', 15, 0.5, (e, t) => {
      if (e.charred && charredAt < 0) charredAt = t;
    });
    expect(charredAt).toBeGreaterThan(4);
    expect(s.charred).toBe(true);
    expect(mul(s, 'wood').strength).toBeLessThanOrEqual(0.4 + 1e-6);
    expect(flammability(s, MATERIALS.wood)).toBe(0);
    // embers keep glowing in the charcoal until it is ash (nothing just vanishes)
    let ashed = false;
    run(s, 'wood', 15, 0.5, (e) => (ashed ||= e.ashed));
    expect(ashed || s.ash >= 1).toBe(true);
    expect(s.ash).toBeCloseTo(1);
    run(s, 'wood', 12);
    expect(s.v[FIRE]).toBe(0);
    expect(fireStage(s)).toBe('charred');
  });
  it('stone does not keep burning', () => {
    const s = new EffectState();
    addEffect(s, MATERIALS.stone, FIRE, 1);
    expect(s.v[FIRE]).toBeLessThan(0.3);
    run(s, 'stone', 1);
    expect(s.v[FIRE]).toBe(0);
    expect(s.charred).toBe(false);
  });
  it('hay burns faster than wood', () => {
    const a = new EffectState(), b = new EffectState();
    addEffect(a, MATERIALS.hay, FIRE, 0.5);
    addEffect(b, MATERIALS.wood, FIRE, 0.5);
    let ta = -1, tb = -1;
    run(a, 'hay', 20, 0.5, (e, t) => e.charred && ta < 0 && (ta = t));
    run(b, 'wood', 20, 0.5, (e, t) => e.charred && tb < 0 && (tb = t));
    expect(ta).toBeGreaterThan(0);
    expect(ta).toBeLessThan(tb);
  });
});

describe('fungus lifecycle', () => {
  it('organic: spores -> infected -> overgrown (heavier, more friction, weaker) -> rotten', () => {
    const s = new EffectState();
    addEffect(s, MATERIALS.wood, FUNGUS, 0.02);
    expect(fungusStage(s, MATERIALS.wood)).toBe('spores');
    run(s, 'wood', 1);
    expect(fungusStage(s, MATERIALS.wood)).toBe('infected');
    while (s.v[FUNGUS]! < 0.6) run(s, 'wood', 0.5);
    expect(fungusStage(s, MATERIALS.wood)).toBe('overgrown');
    const m = mul(s, 'wood');
    expect(m.massMul).toBeCloseTo(strainDef(MERULE).massMul);
    expect(m.friction).toBeGreaterThan(MATERIALS.wood.friction);
    expect(m.strength).toBeCloseTo(strainDef(MERULE).strengthMul);
    let rot = false;
    run(s, 'wood', 10, 0.5, (e) => (rot ||= e.rot));
    expect(rot).toBe(true);
  });
  it('non-organic: only surface patches, never rots', () => {
    const s = new EffectState();
    addEffect(s, MATERIALS.stone, FUNGUS, 0.1);
    let rot = false;
    run(s, 'stone', 60, 0.5, (e) => (rot ||= e.rot));
    expect(rot).toBe(false);
    expect(s.v[FUNGUS]).toBeLessThanOrEqual(strainDef(MERULE).capInorganic + 1e-6);
    expect(s.v[FUNGUS]).toBeGreaterThan(0.3);
    expect(mul(s, 'stone').massMul).toBe(1);
  });
});

describe('acid', () => {
  it('shrinks the object and finally dissolves it', () => {
    const s = new EffectState();
    let dissolved = false;
    for (let i = 0; i < 400 && !dissolved; i++) {
      addEffect(s, MATERIALS.wood, ACID, 0.05);
      run(s, 'wood', dt, 0.5, (e) => (dissolved ||= e.dissolve));
    }
    expect(dissolved).toBe(true);
    expect(s.scale).toBeLessThan(0.5);
  });
  it('glass is immune', () => {
    const s = new EffectState();
    addEffect(s, MATERIALS.glass, ACID, 1);
    run(s, 'glass', 5);
    expect(s.scale).toBe(1);
    expect(s.v[ACID]).toBe(0);
  });
  it('acid resistance slows shrinking', () => {
    const a = new EffectState(), b = new EffectState();
    a.v[ACID] = 1;
    b.v[ACID] = 1;
    run(a, 'wood', 2);
    run(b, 'stone', 2);
    expect(1 - b.scale).toBeLessThan(1 - a.scale);
  });
  it('mass multiplier follows scale^2', () => {
    const s = new EffectState();
    s.scale = 0.5;
    expect(mul(s, 'wood').massMul).toBeCloseTo(0.25);
  });
});

describe('wet, frozen, electrified', () => {
  it('wet decays slowly and reduces flammability', () => {
    const s = new EffectState();
    s.v[WET] = 1;
    expect(flammability(s, MATERIALS.wood)).toBeLessThan(MATERIALS.wood.flammability * 0.2);
    run(s, 'wood', 10);
    expect(s.v[WET]).toBeGreaterThan(0.5);
    expect(s.v[WET]).toBeLessThan(0.8);
  });
  it('frozen: near-zero friction, brittle (strength x0.3), thaws', () => {
    const s = new EffectState();
    s.v[FROZEN] = 1;
    const m = mul(s, 'wood');
    expect(m.friction).toBeCloseTo(0.02);
    expect(m.strength).toBeCloseTo(0.3);
    run(s, 'wood', 40);
    expect(s.v[FROZEN]).toBe(0);
  });
  it('electrified pulses are short', () => {
    const s = new EffectState();
    s.v[ELEC] = 1;
    run(s, 'metal', 0.6);
    expect(s.v[ELEC]).toBe(0);
  });
});

describe('interaction table', () => {
  const rule = (id: string) => {
    const r = INTERACTIONS.find((x) => x.id === id);
    expect(r, id).toBeDefined();
    return r!;
  };
  it('has all required rules', () => {
    for (const id of ['fire+wet', 'fire+frozen', 'fire+fungus', 'wet+elec', 'wet+frozen', 'acid+wet', 'frozen+fungus', 'elec+tnt']) rule(id);
  });
  it('fire + wet -> both reduced, steam', () => {
    const s = new EffectState();
    s.v[FIRE] = 0.8;
    s.v[WET] = 0.8;
    let steam = false;
    run(s, 'wood', 0.5, 0.5, (e) => (steam ||= e.steam));
    expect(steam).toBe(true);
    expect(s.v[WET]).toBeLessThan(0.8);
    expect(s.v[FIRE]).toBeLessThan(0.8);
  });
  it('fire + frozen -> frozen melts into wet', () => {
    const s = new EffectState();
    s.v[FIRE] = 0.6;
    s.v[FROZEN] = 0.5;
    run(s, 'stone', 1);
    expect(s.v[FROZEN]).toBeLessThan(0.3);
    expect(s.v[WET]).toBeGreaterThan(0.1);
  });
  it('fire + fungus -> fungus burns out fast with a burning spore burst', () => {
    const s = new EffectState();
    s.v[FIRE] = 0.6;
    s.v[FUNGUS] = 0.5;
    let burst = 0;
    run(s, 'wood', 1, 0.5, (e) => e.sporeBurst && burst++);
    expect(burst).toBe(1);
    expect(s.v[FUNGUS]).toBeLessThan(0.1);
  });
  it('wet + electrified -> conduction strongly increased', () => {
    const s = new EffectState();
    s.v[ELEC] = 0.9;
    s.v[WET] = 1;
    run(s, 'wood', 0.1);
    expect(s.conductBoost).toBeGreaterThan(1.8);
    const d = new EffectState();
    d.v[ELEC] = 0.9;
    run(d, 'wood', 0.1);
    expect(d.conductBoost).toBe(1);
  });
  it('wet + frozen -> freezes faster', () => {
    const a = new EffectState(), b = new EffectState();
    a.v[FROZEN] = 0.4;
    a.v[WET] = 0.8;
    b.v[FROZEN] = 0.4;
    run(a, 'wood', 1);
    run(b, 'wood', 1);
    expect(a.v[FROZEN]).toBeGreaterThan(b.v[FROZEN]! + 0.2);
  });
  it('acid + wet -> acid diluted (slower shrink)', () => {
    const a = new EffectState(), b = new EffectState();
    a.v[ACID] = 1;
    a.v[WET] = 1;
    b.v[ACID] = 1;
    run(a, 'wood', 2);
    run(b, 'wood', 2);
    expect(1 - a.scale).toBeLessThan((1 - b.scale) * 0.7);
  });
  it('frozen + fungus -> fungus growth paused', () => {
    const s = new EffectState();
    s.v[FROZEN] = 0.9;
    s.v[FUNGUS] = 0.3;
    run(s, 'wood', 3);
    expect(s.v[FUNGUS]).toBeCloseTo(0.3, 5);
  });
  it('electrified + TNT -> explosion (once)', () => {
    const s = new EffectState();
    s.v[ELEC] = 0.8;
    let n = 0;
    run(s, 'tnt', 1, 0.5, (e) => e.explode && n++);
    expect(n).toBe(1);
  });
  it('fire above a threshold sets off TNT; a little fire does not', () => {
    const a = new EffectState();
    a.v[FIRE] = 0.1;
    let n = 0;
    const ev = new EffectEvents();
    tickEffects(a, MATERIALS.tnt, 0.5, dt, ev);
    if (ev.explode) n++;
    expect(n).toBe(0);
    const b = new EffectState();
    b.v[FIRE] = 0.5;
    run(b, 'tnt', 0.2, 0.5, (e) => e.explode && n++);
    expect(n).toBe(1);
  });
  it('electricity ignites hay', () => {
    const s = new EffectState();
    s.v[ELEC] = 0.9;
    run(s, 'hay', 0.1);
    expect(s.v[FIRE]).toBeGreaterThan(0.4);
  });
});

describe('physics multipliers are only recomputed on threshold crossings', () => {
  it('physKey is stable under small changes and changes at thresholds', () => {
    const s = new EffectState();
    const k0 = physKey(s, MATERIALS.wood);
    s.v[FROZEN] = 0.3;
    expect(physKey(s, MATERIALS.wood)).toBe(k0);
    s.v[FROZEN] = 0.55;
    expect(physKey(s, MATERIALS.wood)).not.toBe(k0);
    const k1 = physKey(s, MATERIALS.wood);
    s.v[WET] = 0.7;
    s.v[FIRE] = 0.3;
    expect(physKey(s, MATERIALS.wood)).toBe(k1);
    s.scale = 0.9;
    expect(physKey(s, MATERIALS.wood)).not.toBe(k1);
  });
  it('base material values pass through unchanged without effects', () => {
    for (const id of Object.keys(MATERIALS) as (keyof typeof MATERIALS)[]) {
      const m = mul(new EffectState(), id);
      expect(m.strength).toBe(1);
      expect(m.friction).toBe(MATERIALS[id].friction);
      expect(m.massMul).toBe(1);
    }
  });
});
