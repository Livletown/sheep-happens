import type { MaterialId } from '../data/materials';
import type { Rng } from '../core/rng';
import { rectPoly, regularPoly, type Poly } from '../fracture/geometry';
import type { ObjTag } from './types';

/** A piece to spawn: polygon centred on its centroid, at world position (x,y). */
export interface PieceSpec {
  mat: MaterialId;
  poly: Poly;
  x: number;
  y: number;
  tag: ObjTag;
}

export type StructureKind = 'hut' | 'tower' | 'greenhouse' | 'shed' | 'hay' | 'fence' | 'crates' | 'tnt';

export interface StructureDef {
  width: number;
  build(cx: number, gy: number, rng: Rng, out: PieceSpec[]): void;
}

const GAP = 0.004;

function box(out: PieceSpec[], mat: MaterialId, x: number, bottom: number, w: number, h: number, tag: ObjTag = 'block'): number {
  out.push({ mat, poly: rectPoly(w, h), x, y: bottom + h / 2 + GAP, tag });
  return bottom + h + GAP;
}

export function barrelPoly(): Poly {
  // octagon with flat top/bottom, 0.6 wide x 0.8 tall
  return regularPoly(8, 0.32, 0.43, Math.PI / 8);
}

function barrel(out: PieceSpec[], x: number, bottom: number): number {
  const p = barrelPoly();
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < p.length; i += 2) {
    minY = Math.min(minY, p[i]!);
    maxY = Math.max(maxY, p[i]!);
  }
  out.push({ mat: 'tnt', poly: p, x, y: bottom - minY + GAP, tag: 'tnt' });
  return bottom + (maxY - minY) + GAP;
}

function crate(out: PieceSpec[], x: number, bottom: number, s = 0.8): number {
  return box(out, 'wood', x, bottom, s, s, 'crate');
}

/** Triangle roof: base width w, height h, base at y = bottom. Centroid is at h/3. */
function roof(out: PieceSpec[], mat: MaterialId, x: number, bottom: number, w: number, h: number): void {
  const poly = [-w / 2, -h / 3, w / 2, -h / 3, 0, (2 * h) / 3];
  out.push({ mat, poly, x, y: bottom + h / 3 + GAP, tag: 'block' });
}

export const STRUCTURES: Record<StructureKind, StructureDef> = {
  hut: {
    width: 4.0,
    build(cx, gy, rng, out) {
      const logW = 0.42, logH = 0.5, rows = 4;
      for (const side of [-1, 1]) {
        let b = gy;
        for (let r = 0; r < rows; r++) b = box(out, 'wood', cx + side * 1.45, b, logW, logH);
      }
      const top = gy + rows * (logH + GAP);
      const beamTop = box(out, 'wood', cx, top, 3.5, 0.24);
      roof(out, 'wood', cx, beamTop, 3.9, 1.25);
      if (rng.chance(0.6)) crate(out, cx + rng.range(-0.4, 0.4), gy, 0.7);
      else barrel(out, cx, gy);
    },
  },
  tower: {
    width: 2.2,
    build(cx, gy, _rng, out) {
      let b = gy;
      const h = 0.55;
      for (let r = 0; r < 6; r++) {
        if (r % 2 === 0) b = box(out, 'stone', cx, b, 2.0, h);
        else {
          box(out, 'stone', cx - 0.52, b, 0.94, h);
          b = box(out, 'stone', cx + 0.52, b, 0.94, h);
        }
      }
      box(out, 'stone', cx - 0.72, b, 0.52, 0.45);
      box(out, 'stone', cx + 0.72, b, 0.52, 0.45);
    },
  },
  greenhouse: {
    width: 3.3,
    build(cx, gy, rng, out) {
      const postH = 1.5, postW = 0.14;
      for (const px of [-1.45, 0, 1.45]) box(out, 'glass', cx + px, gy, postW, postH);
      const top = gy + postH + GAP;
      const paneTop = box(out, 'glass', cx - 0.735, top, 1.45, 0.12);
      box(out, 'glass', cx + 0.735, top, 1.45, 0.12);
      roof(out, 'glass', cx, paneTop, 1.3, 0.5);
      // plants inside: small hay bale and a crate
      box(out, 'hay', cx - 0.72, gy, 0.7, 0.45);
      if (rng.chance(0.5)) crate(out, cx + 0.72, gy, 0.55);
      else box(out, 'hay', cx + 0.72, gy, 0.6, 0.4);
    },
  },
  shed: {
    width: 3.1,
    build(cx, gy, _rng, out) {
      const wallH = 1.7;
      box(out, 'metal', cx - 1.4, gy, 0.16, wallH);
      box(out, 'metal', cx + 1.4, gy, 0.16, wallH);
      box(out, 'metal', cx, gy + wallH + GAP, 3.1, 0.15);
      barrel(out, cx - 0.4, gy);
      crate(out, cx + 0.5, gy, 0.7);
    },
  },
  fence: {
    width: 3.4,
    build(cx, gy, _rng, out) {
      const postH = 0.95, n = 4, sp = 1.0;
      const x0 = cx - ((n - 1) * sp) / 2;
      for (let i = 0; i < n; i++) box(out, 'metal', x0 + i * sp, gy, 0.12, postH);
      const top = gy + postH + GAP;
      for (let i = 0; i < n - 1; i++) box(out, 'metal', x0 + (i + 0.5) * sp, top, sp - 0.02, 0.1);
    },
  },
  hay: {
    width: 3.3,
    build(cx, gy, _rng, out) {
      const w = 1.0, h = 0.6;
      for (const i of [-1, 0, 1]) box(out, 'hay', cx + i * (w + 0.04), gy, w, h);
      const r2 = gy + h + GAP;
      for (const i of [-0.5, 0.5]) box(out, 'hay', cx + i * (w + 0.04), r2, w, h);
      box(out, 'hay', cx, r2 + h + GAP, w, h);
    },
  },
  crates: {
    width: 3.0,
    build(cx, gy, rng, out) {
      crate(out, cx - 0.85, gy);
      const t = crate(out, cx, gy);
      crate(out, cx - 0.42, t);
      if (rng.chance(0.7)) barrel(out, cx + 0.95, gy);
      else crate(out, cx + 0.9, gy, 0.6);
    },
  },
  tnt: {
    width: 2.6,
    build(cx, gy, _rng, out) {
      barrel(out, cx - 0.7, gy);
      const bt = barrel(out, cx, gy);
      barrel(out, cx + 0.7, gy);
      const pt = box(out, 'wood', cx - 0.35, bt, 1.4, 0.15);
      barrel(out, cx - 0.35, pt);
    },
  },
};
