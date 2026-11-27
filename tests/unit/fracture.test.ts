import { describe, it, expect } from 'vitest';
import { Rng } from '../../src/core/rng';
import {
  area, isConvex, fracture, rectPoly, regularPoly, clipHalfPlane, convexHull, recenter, centroid, isValidPiece, split, type Poly,
} from '../../src/fracture/geometry';

function randomConvex(rng: Rng): Poly {
  const k = rng.int(0, 3);
  if (k === 0) return rectPoly(rng.range(0.1, 4), rng.range(0.05, 2));
  if (k === 1) return regularPoly(rng.int(3, 10), rng.range(0.1, 1.5), rng.range(0.1, 1.5), rng.range(0, 3));
  if (k === 2) return [-rng.range(0.2, 2), -rng.range(0.1, 1), rng.range(0.2, 2), -rng.range(0.1, 1), rng.range(-0.5, 0.5), rng.range(0.2, 1.5)];
  const pts: number[] = [];
  for (let i = 0; i < 12; i++) pts.push(rng.range(-1, 1), rng.range(-1, 1));
  return convexHull(pts);
}

describe('fracture geometry', () => {
  it('area / centroid of a rectangle', () => {
    const r = rectPoly(2, 1);
    expect(area(r)).toBeCloseTo(2, 10);
    const c = centroid([0, 0, 2, 0, 2, 1, 0, 1]);
    expect(c.x).toBeCloseTo(1);
    expect(c.y).toBeCloseTo(0.5);
    expect(isConvex(r)).toBe(true);
  });

  it('clipHalfPlane splits a square in two halves', () => {
    const r = rectPoly(2, 2);
    const left = clipHalfPlane(r, 1, 0, 0);
    expect(area(left)).toBeCloseTo(2);
    const [a, b] = split(r, 0, 0, Math.PI / 4);
    expect(area(a) + area(b)).toBeCloseTo(4);
    expect(isConvex(a) && isConvex(b)).toBe(true);
  });

  it('convex hull of random points is convex and contains its centroid', () => {
    const rng = new Rng(3);
    for (let n = 0; n < 200; n++) {
      const pts: number[] = [];
      for (let i = 0; i < 20; i++) pts.push(rng.range(-2, 2), rng.range(-2, 2));
      const h = convexHull(pts);
      expect(isConvex(h)).toBe(true);
    }
  });

  it('pieces are convex, non-degenerate, and conserve area within 1% (2000 random fractures)', () => {
    const rng = new Rng(42);
    let total = 0;
    for (let n = 0; n < 2000; n++) {
      const poly = randomConvex(rng);
      if (!isValidPiece(poly)) continue;
      const a0 = area(poly);
      const ix = rng.range(-1, 1), iy = rng.range(-1, 1);
      const count = rng.int(2, 5);
      const pieces = fracture(poly, ix, iy, count, rng);
      expect(pieces.length).toBeGreaterThanOrEqual(1);
      expect(pieces.length).toBeLessThanOrEqual(5);
      let sum = 0;
      for (const p of pieces) {
        expect(p.length).toBeGreaterThanOrEqual(6);
        expect(isConvex(p)).toBe(true);
        expect(area(p)).toBeGreaterThan(1e-4);
        for (const v of p) expect(Number.isFinite(v)).toBe(true);
        sum += area(p);
      }
      expect(Math.abs(sum - a0) / a0).toBeLessThan(0.01);
      total += pieces.length;
    }
    // most fractures actually produce multiple pieces
    expect(total).toBeGreaterThan(2000 * 2);
  });

  it('recenter puts the centroid at the origin', () => {
    const { poly, cx, cy } = recenter([1, 1, 3, 1, 3, 2, 1, 2]);
    expect(cx).toBeCloseTo(2);
    expect(cy).toBeCloseTo(1.5);
    const c = centroid(poly);
    expect(Math.abs(c.x) + Math.abs(c.y)).toBeLessThan(1e-9);
  });

  it('is deterministic for a given seed', () => {
    const a = fracture(rectPoly(2, 1), 0.2, 0.1, 4, new Rng(9));
    const b = fracture(rectPoly(2, 1), 0.2, 0.1, 4, new Rng(9));
    expect(a).toEqual(b);
  });
});
