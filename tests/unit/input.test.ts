import { describe, it, expect, beforeAll } from 'vitest';
import RAPIER from '@dimforge/rapier2d-compat';
import { computeLayout, zoneAt, joystickAxis, isTap } from '../../src/input/gestures';
import { predictTrajectory, throwVelocity } from '../../src/tools/trajectory';
import { DT, GRAVITY, THROW_MAX, SOLVER_ITERATIONS } from '../../src/core/config';

describe('gesture mapping', () => {
  const L = computeLayout(915, 412);
  it('the bottom-left corner is the joystick', () => {
    expect(zoneAt(L, 10, 300)).toBe('joystick');
    expect(zoneAt(L, 300, 380)).toBe('joystick');
  });
  it('the upper left is tool area, so you can hit things on your left', () => {
    expect(zoneAt(L, 300, 100)).toBe('action');
    expect(zoneAt(L, 40, 200)).toBe('action');
  });
  it('bottom-right corner is the jump button', () => {
    expect(zoneAt(L, L.jumpX, L.jumpY)).toBe('jump');
    expect(zoneAt(L, L.w - 5, L.h - 5)).toBe('jump');
  });
  it('the rest of the right side is the action area', () => {
    expect(zoneAt(L, 600, 150)).toBe('action');
    expect(zoneAt(L, 900, 60)).toBe('action');
    expect(zoneAt(L, 320, 380)).toBe('action');
  });
  it('joystick axis has a dead-zone and clamps', () => {
    expect(joystickAxis(100, 105, 60)).toBe(0);
    expect(joystickAxis(100, 400, 60)).toBe(1);
    expect(joystickAxis(100, -400, 60)).toBe(-1);
    const half = joystickAxis(100, 130, 60);
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.5);
  });
  it('tap detection', () => {
    expect(isTap(3, 4, 0.1)).toBe(true);
    expect(isTap(30, 0, 0.1)).toBe(false);
    expect(isTap(0, 0, 1)).toBe(false);
  });
  it('layout scales to small screens', () => {
    const s = computeLayout(640, 300);
    expect(s.jumpR).toBeGreaterThanOrEqual(34);
    expect(s.jumpX + s.jumpR).toBeLessThan(640);
  });
});

describe('trajectory prediction', () => {
  beforeAll(async () => {
    await RAPIER.init();
  });

  it('throw velocity follows the drag and is clamped', () => {
    const v = throwVelocity(1, 1, { x: 0, y: 0 });
    expect(v.x).toBeCloseTo(v.y);
    const big = throwVelocity(100, 0, { x: 0, y: 0 });
    expect(big.x).toBeCloseTo(THROW_MAX);
  });

  it('matches a Rapier ball in flight within 2 cm', () => {
    const world = new RAPIER.World({ x: 0, y: GRAVITY });
    world.timestep = DT;
    world.numSolverIterations = SOLVER_ITERATIONS;
    const vx = 7.3, vy = 9.1;
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0).setLinvel(vx, vy).setLinearDamping(0));
    world.createCollider(RAPIER.ColliderDesc.ball(0.2).setDensity(4), b);
    const out = new Float32Array(200);
    const n = predictTrajectory(0, 0, vx, vy, GRAVITY, DT, 1, 90, out);
    let maxErr = 0;
    for (let i = 0; i < n; i++) {
      const t = b.translation();
      maxErr = Math.max(maxErr, Math.hypot(t.x - out[i * 2]!, t.y - out[i * 2 + 1]!));
      world.step();
    }
    expect(maxErr).toBeLessThan(0.02);
    world.free();
  });

  it('stops at the ground', () => {
    const out = new Float32Array(200);
    const n = predictTrajectory(0, 1, 5, 5, GRAVITY, DT, 4, 100, out, () => 0);
    expect(n).toBeLessThan(100);
    expect(out[(n - 1) * 2 + 1]!).toBeLessThan(0.5);
  });
});
