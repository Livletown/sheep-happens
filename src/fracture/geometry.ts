/**
 * Convex polygon geometry. Polygons are flat arrays [x0,y0,x1,y1,...] in counter-clockwise order.
 * Pure functions (allocation is fine: only used when something breaks, never per frame).
 */
import type { Rng } from '../core/rng';

export type Poly = number[];

export function area(p: Poly): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2]! * p[j * 2 + 1]! - p[j * 2]! * p[i * 2 + 1]!;
  }
  return a / 2;
}

export function centroid(p: Poly): { x: number; y: number } {
  let cx = 0, cy = 0, a = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = p[i * 2]!, y0 = p[i * 2 + 1]!, x1 = p[j * 2]!, y1 = p[j * 2 + 1]!;
    const c = x0 * y1 - x1 * y0;
    a += c;
    cx += (x0 + x1) * c;
    cy += (y0 + y1) * c;
  }
  a /= 2;
  if (Math.abs(a) < 1e-12) {
    // degenerate: vertex average
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) {
      sx += p[i * 2]!;
      sy += p[i * 2 + 1]!;
    }
    return { x: sx / n, y: sy / n };
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/** True if strictly convex (CCW) with no repeated or collinear vertices. */
export function isConvex(p: Poly, eps = 1e-9): boolean {
  const n = p.length / 2;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = i, b = (i + 1) % n, c = (i + 2) % n;
    const abx = p[b * 2]! - p[a * 2]!, aby = p[b * 2 + 1]! - p[a * 2 + 1]!;
    const bcx = p[c * 2]! - p[b * 2]!, bcy = p[c * 2 + 1]! - p[b * 2 + 1]!;
    if (abx * bcy - aby * bcx <= eps) return false;
  }
  return true;
}

/** Remove duplicate and collinear vertices; ensure CCW. */
export function clean(p: Poly, eps = 1e-6): Poly {
  let pts: Poly = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const x = p[i * 2]!, y = p[i * 2 + 1]!;
    const m = pts.length;
    if (m >= 2 && Math.abs(pts[m - 2]! - x) < eps && Math.abs(pts[m - 1]! - y) < eps) continue;
    pts.push(x, y);
  }
  if (pts.length >= 4) {
    const m = pts.length;
    if (Math.abs(pts[0]! - pts[m - 2]!) < eps && Math.abs(pts[1]! - pts[m - 1]!) < eps) pts.length = m - 2;
  }
  // remove collinear (repeat until stable)
  let changed = true;
  while (changed && pts.length >= 6) {
    changed = false;
    const k = pts.length / 2;
    for (let i = 0; i < k; i++) {
      const a = (i + k - 1) % k, c = (i + 1) % k;
      const abx = pts[i * 2]! - pts[a * 2]!, aby = pts[i * 2 + 1]! - pts[a * 2 + 1]!;
      const bcx = pts[c * 2]! - pts[i * 2]!, bcy = pts[c * 2 + 1]! - pts[i * 2 + 1]!;
      const cross = abx * bcy - aby * bcx;
      const len = Math.hypot(abx, aby) * Math.hypot(bcx, bcy);
      if (Math.abs(cross) <= 1e-7 * Math.max(len, 1e-12) || len < eps * eps) {
        pts.splice(i * 2, 2);
        changed = true;
        break;
      }
    }
  }
  if (pts.length >= 6 && area(pts) < 0) pts = reverse(pts);
  return pts;
}

function reverse(p: Poly): Poly {
  const out: Poly = [];
  for (let i = p.length / 2 - 1; i >= 0; i--) out.push(p[i * 2]!, p[i * 2 + 1]!);
  return out;
}

/** Keep the part of convex polygon p where nx*x + ny*y <= d. */
export function clipHalfPlane(p: Poly, nx: number, ny: number, d: number): Poly {
  const out: Poly = [];
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = p[i * 2]!, ay = p[i * 2 + 1]!, bx = p[j * 2]!, by = p[j * 2 + 1]!;
    const da = nx * ax + ny * ay - d, db = nx * bx + ny * by - d;
    if (da <= 0) out.push(ax, ay);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
  }
  return out;
}

/** Split a convex polygon by the line through (px,py) with direction angle `ang`. */
export function split(p: Poly, px: number, py: number, ang: number): [Poly, Poly] {
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const d = nx * px + ny * py;
  return [clean(clipHalfPlane(p, nx, ny, d)), clean(clipHalfPlane(p, -nx, -ny, -d))];
}

export function bounds(p: Poly): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i]!, y = p[i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

export function containsPoint(p: Poly, x: number, y: number): boolean {
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ex = p[j * 2]! - p[i * 2]!, ey = p[j * 2 + 1]! - p[i * 2 + 1]!;
    if (ex * (y - p[i * 2 + 1]!) - ey * (x - p[i * 2]!) < 0) return false;
  }
  return true;
}

/** Minimum width of the polygon's bounding box (used to reject slivers). */
function minExtent(p: Poly): number {
  const b = bounds(p);
  return Math.min(b.maxX - b.minX, b.maxY - b.minY);
}

export function isValidPiece(p: Poly, minArea = 1e-4): boolean {
  return p.length >= 6 && isConvex(p) && area(p) > minArea && minExtent(p) > 0.01;
}

/**
 * Fracture a convex polygon into `count` convex pieces using random slicing lines through
 * the impact area. Returns pieces whose areas sum to the original area.
 */
export function fracture(poly: Poly, ix: number, iy: number, count: number, rng: Rng): Poly[] {
  const total = area(poly);
  let pieces: Poly[] = [poly];
  const b = bounds(poly);
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  let guard = 0;
  while (pieces.length < count && guard++ < count * 8) {
    // pick the largest piece
    let bi = 0, ba = -1;
    for (let i = 0; i < pieces.length; i++) {
      const a = area(pieces[i]!);
      if (a > ba) {
        ba = a;
        bi = i;
      }
    }
    const target = pieces[bi]!;
    const c = centroid(target);
    // line through a point between the impact point and the piece centroid (inside the piece)
    let px = ix + rng.range(-0.15, 0.15) * size, py = iy + rng.range(-0.15, 0.15) * size;
    if (!containsPoint(target, px, py)) {
      const t = rng.range(0.2, 0.6);
      px = c.x + (px - c.x) * t;
      py = c.y + (py - c.y) * t;
      if (!containsPoint(target, px, py)) {
        px = c.x;
        py = c.y;
      }
    }
    const ang = rng.range(0, Math.PI);
    const [l, r] = split(target, px, py, ang);
    if (!isValidPiece(l) || !isValidPiece(r)) continue;
    pieces = pieces.slice(0, bi).concat([l, r], pieces.slice(bi + 1));
  }
  // safety: area conservation (clip is exact up to fp error)
  let sum = 0;
  for (const p of pieces) sum += area(p);
  if (Math.abs(sum - total) > Math.abs(total) * 0.01) return [poly];
  return pieces;
}

/** Translate polygon so its centroid is at the origin; returns the offset. */
export function recenter(p: Poly): { poly: Poly; cx: number; cy: number } {
  const c = centroid(p);
  const out: Poly = new Array(p.length);
  for (let i = 0; i < p.length; i += 2) {
    out[i] = p[i]! - c.x;
    out[i + 1] = p[i + 1]! - c.y;
  }
  return { poly: out, cx: c.x, cy: c.y };
}

export function rectPoly(w: number, h: number): Poly {
  const x = w / 2, y = h / 2;
  return [-x, -y, x, -y, x, y, -x, y];
}

export function regularPoly(n: number, rx: number, ry: number, rot = 0): Poly {
  const p: Poly = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    p.push(Math.cos(a) * rx, Math.sin(a) * ry);
  }
  return p;
}

/** Convex hull (Andrew's monotone chain), CCW, from flat point list. */
export function convexHull(pts: Poly): Poly {
  const n = pts.length / 2;
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(i);
  idx.sort((a, b) => pts[a * 2]! - pts[b * 2]! || pts[a * 2 + 1]! - pts[b * 2 + 1]!);
  const cross = (o: number, a: number, b: number) =>
    (pts[a * 2]! - pts[o * 2]!) * (pts[b * 2 + 1]! - pts[o * 2 + 1]!) - (pts[a * 2 + 1]! - pts[o * 2 + 1]!) * (pts[b * 2]! - pts[o * 2]!);
  const lower: number[] = [];
  for (const i of idx) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, i) <= 0) lower.pop();
    lower.push(i);
  }
  const upper: number[] = [];
  for (let k = idx.length - 1; k >= 0; k--) {
    const i = idx[k]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, i) <= 0) upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  const out: Poly = [];
  for (const i of lower.concat(upper)) out.push(pts[i * 2]!, pts[i * 2 + 1]!);
  return clean(out);
}

/** Bounding radius about origin. */
export function radius(p: Poly): number {
  let r = 0;
  for (let i = 0; i < p.length; i += 2) r = Math.max(r, Math.hypot(p[i]!, p[i + 1]!));
  return r;
}
