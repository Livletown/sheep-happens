import type { MaterialId } from '../data/materials';
import type { Rng } from '../core/rng';
import { rectPoly, regularPoly, type Poly } from '../fracture/geometry';
import type { ObjTag } from './types';
import type { Item } from '../data/items';

/** A piece to spawn: polygon centred on its centroid, at world position (x,y). */
export interface PieceSpec {
  mat: MaterialId;
  poly: Poly;
  x: number;
  y: number;
  tag: ObjTag;
  /** something to find inside (released when it breaks) */
  holds?: Item;
  /** it also lets the find out when it burns / is electrified */
  releaseOn?: 'elec' | 'fire';
  /** potion that spills out when it breaks (fire hydrant: water) */
  payload?: number;
}

export type StructureKind = 'hut' | 'tower' | 'greenhouse' | 'shed' | 'hay' | 'fence' | 'crates' | 'tnt' | 'quarry' | 'car' | 'bins' | 'bushes' | 'booth'
  | 'logpile' | 'hive' | 'boulders' | 'minecart' | 'explosives' | 'gastanks' | 'fuel' | 'containers' | 'toilets'
  | 'garden' | 'piano' | 'melons' | 'atms' | 'statue' | 'swordstone' | 'freezer' | 'firetruck' | 'dozerpark';

/** what stands in the town's street / in the farmland */
export const TOWN_KINDS: readonly StructureKind[] = ['car', 'bins', 'bushes', 'booth'];
export const FARM_KINDS: readonly StructureKind[] = ['hut', 'tower', 'greenhouse', 'shed', 'hay'];
export const FARM_EXTRAS: readonly StructureKind[] = ['fence', 'crates', 'hay'];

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
      crate(out, cx + rng.range(-0.4, 0.4), gy, 0.7);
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
      // the builders' toolbox: the sledgehammer is inside
      box(out, 'wood', cx - 0.45, gy, 0.8, 0.45, 'crate');
      out[out.length - 1]!.holds = { kind: 'tool', id: 'hammer' };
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
      crate(out, cx + 0.9, gy, 0.6);
    },
  },
  // the fire truck in front of the fire station, the bulldozer at the builders' yard
  firetruck: {
    width: 7.2,
    build(cx, gy, _rng, out) {
      out.push({ mat: 'carbody', poly: rectPoly(6.4, 2.0), x: cx, y: gy + 1.03, tag: 'truck' });
    },
  },
  dozerpark: {
    width: 5.2,
    build(cx, gy, _rng, out) {
      out.push({ mat: 'carbody', poly: rectPoly(4.4, 2.3), x: cx, y: gy + 1.18, tag: 'dozer' });
    },
  },
  // the sword in the stone (forest): only a sledgehammer (or a blast) cracks it
  swordstone: {
    width: 2.2,
    build(cx, gy, _rng, out) {
      box(out, 'stone', cx, gy, 1.5, 0.95, 'swordstone');
      out[out.length - 1]!.holds = { kind: 'weapon', i: 0 };
    },
  },
  // the dairy's chest freezer (farm): the frost potion keeps cold in it. Melt it or smash it.
  freezer: {
    width: 2.4,
    build(cx, gy, _rng, out) {
      box(out, 'plastic', cx - 0.3, gy, 1.3, 0.8, 'crate');
      const fr = out[out.length - 1]!;
      fr.holds = { kind: 'potion', i: 4 };
      fr.releaseOn = 'fire';
      box(out, 'metal', cx + 0.75, gy, 0.42, 0.8, 'block'); // a milk churn
    },
  },
  quarry: {
    width: 3.4,
    build(cx, gy, _rng, out) {
      // a little stone quarry with the demolition crew's steel explosives locker (the bombs are
      // inside: it takes an explosion to crack it)
      box(out, 'stone', cx - 1.0, gy, 1.2, 0.8);
      box(out, 'stone', cx - 1.0, gy + 0.8 + GAP, 0.9, 0.6);
      box(out, 'stone', cx + 1.2, gy, 0.8, 0.6);
      box(out, 'metal', cx + 0.25, gy, 0.8, 0.7, 'crate');
      out[out.length - 1]!.holds = { kind: 'tool', id: 'bomb' };
    },
  },
  car: {
    width: 3.4,
    build(cx, gy, rng, out) {
      // a parked car: the steel body (wheels drawn on it) and its glass cabin on top
      // one solid body (the cabin and windows are drawn on it): you can drive it
      void rng;
      const body = [-1.45, -0.4, 1.45, -0.4, 1.45, 0.1, 0.55, 0.55, -0.75, 0.55, -1.45, 0.1];
      out.push({ mat: 'carbody', poly: body, x: cx, y: gy + 0.4 + 0.18 + GAP, tag: 'car' });
    },
  },
  bins: {
    width: 2.6,
    build(cx, gy, rng, out) {
      const n = rng.int(2, 3);
      for (let i = 0; i < n; i++) box(out, 'plastic', cx - 0.75 + i * 0.75, gy, 0.6, 0.9, 'bin');
    },
  },
  bushes: {
    width: 3.2,
    build(cx, gy, rng, out) {
      const n = rng.int(2, 3);
      let x = cx - 1.3;
      for (let i = 0; i < n; i++) {
        const w = rng.range(0.8, 1.0), h = rng.range(0.7, 0.95);
        out.push({ mat: 'leaves', poly: regularPoly(8, w / 2, h / 2, Math.PI / 8), x: x + w / 2, y: gy + h / 2 + GAP, tag: 'bush' });
        x += w + 0.06;
      }
    },
  },
  booth: {
    width: 1.8,
    build(cx, gy, _rng, out) {
      // a red phone booth: glass box under a steel roof
      box(out, 'glass', cx, gy, 0.95, 2.0, 'booth');
      box(out, 'castiron', cx, gy + 2.0 + GAP, 1.1, 0.18);
    },
  },
  logpile: {
    width: 3.0,
    build(cx, gy, _rng, out) {
      for (let i = 0; i < 3; i++) out.push({ mat: 'wood', poly: regularPoly(8, 0.42, 0.3, Math.PI / 8), x: cx - 0.85 + i * 0.85, y: gy + 0.3 + GAP, tag: 'log' });
      for (let i = 0; i < 2; i++) out.push({ mat: 'wood', poly: regularPoly(8, 0.42, 0.3, Math.PI / 8), x: cx - 0.42 + i * 0.85, y: gy + 0.9 + 2 * GAP, tag: 'log' });
    },
  },
  hive: {
    width: 1.6,
    build(cx, gy, _rng, out) {
      // a beehive on its stand: break it and the bees come out
      box(out, 'wood', cx, gy, 0.9, 0.5);
      out.push({ mat: 'hay', poly: regularPoly(8, 0.38, 0.45, Math.PI / 8), x: cx, y: gy + 0.5 + 0.45 + 2 * GAP, tag: 'hive' });
    },
  },
  boulders: {
    width: 3.2,
    build(cx, gy, rng, out) {
      const r1 = rng.range(0.55, 0.75), r2 = rng.range(0.4, 0.55);
      out.push({ mat: 'stone', poly: regularPoly(9, r1, r1 * 0.85, 0.2), x: cx - 0.7, y: gy + r1 * 0.85 + GAP, tag: 'boulder' });
      out.push({ mat: 'stone', poly: regularPoly(8, r2, r2 * 0.85, 0.5), x: cx + 0.75, y: gy + r2 * 0.85 + GAP, tag: 'boulder' });
    },
  },
  minecart: {
    width: 2.4,
    build(cx, gy, _rng, out) {
      const cart = [-0.75, -0.35, 0.75, -0.35, 0.95, 0.35, -0.95, 0.35];
      out.push({ mat: 'metal', poly: cart, x: cx, y: gy + 0.35 + 0.12 + GAP, tag: 'minecart' });
      out.push({ mat: 'stone', poly: regularPoly(7, 0.3, 0.25, 0), x: cx - 0.3, y: gy + 0.94 + 0.25, tag: 'boulder' });
      out.push({ mat: 'stone', poly: regularPoly(7, 0.25, 0.22, 1), x: cx + 0.35, y: gy + 0.94 + 0.22, tag: 'boulder' });
    },
  },
  explosives: {
    width: 2.4,
    build(cx, gy, _rng, out) {
      // the miners' blasting boxes: TNT, handle with care (very destructive)
      barrel(out, cx - 0.65, gy);
      box(out, 'tnt', cx + 0.2, gy, 0.6, 0.5, 'tnt');
      box(out, 'tnt', cx + 0.2, gy + 0.5 + GAP, 0.6, 0.5, 'tnt');
    },
  },
  gastanks: {
    width: 2.4,
    build(cx, gy, _rng, out) {
      // gas cylinders: a spark, a bullet or a good knock and they go off (very destructive)
      for (let i = 0; i < 3; i++) box(out, 'metal', cx - 0.6 + i * 0.6, gy, 0.42, 1.1, 'gas');
    },
  },
  fuel: {
    width: 2.6,
    build(cx, gy, _rng, out) {
      // fuel drums: they explode in a fireball and spill burning fuel
      const p = regularPoly(8, 0.32, 0.45, Math.PI / 8);
      for (let i = 0; i < 3; i++) out.push({ mat: 'metal', poly: p, x: cx - 0.7 + i * 0.7, y: gy + 0.45 + GAP, tag: 'fuel' });
      out.push({ mat: 'metal', poly: p, x: cx - 0.35, y: gy + 1.36 + 2 * GAP, tag: 'fuel' });
    },
  },
  containers: {
    width: 3.8,
    build(cx, gy, rng, out) {
      box(out, 'metal', cx, gy, 3.4, 1.4, 'container');
      if (rng.chance(0.5)) box(out, 'metal', cx + 0.3, gy + 1.4 + GAP, 2.6, 1.2, 'container');
    },
  },
  toilets: {
    width: 2.6,
    build(cx, gy, _rng, out) {
      // portable toilets (plastic cabins) with a porcelain bowl next to them
      box(out, 'plastic', cx - 0.6, gy, 0.95, 2.1, 'toilet');
      box(out, 'porcelain', cx + 0.6, gy, 0.5, 0.45, 'toilet');
    },
  },
  garden: {
    width: 3.2,
    build(cx, gy, rng, out) {
      // a suburban garden: gnomes and a barbecue that is always lit
      box(out, 'stone', cx - 1.1, gy, 0.32, 0.5, 'gnome');
      box(out, 'stone', cx - 0.6, gy, 0.32, 0.5, 'gnome');
      box(out, 'metal', cx + 0.6, gy, 0.9, 0.8, 'bbq');
      if (rng.chance(0.5)) box(out, 'stone', cx + 1.3, gy, 0.32, 0.5, 'gnome');
    },
  },
  piano: {
    width: 2.4,
    build(cx, gy, _rng, out) {
      // somebody left their piano on the lawn
      box(out, 'wood', cx, gy, 1.8, 1.2, 'piano');
    },
  },
  melons: {
    width: 2.6,
    build(cx, gy, _rng, out) {
      // a crate of watermelons
      const top = box(out, 'wood', cx, gy, 1.6, 0.5, 'crate');
      for (let i = 0; i < 3; i++) out.push({ mat: 'fruit', poly: regularPoly(8, 0.26, 0.21, 0), x: cx - 0.52 + i * 0.52, y: top + 0.21 + GAP, tag: 'melon' });
    },
  },
  atms: {
    width: 1.8,
    build(cx, gy, _rng, out) {
      // a cash machine: crack it and money flies out
      box(out, 'metal', cx, gy, 0.8, 1.6, 'atm');
    },
  },
  statue: {
    width: 2.4,
    build(cx, gy, _rng, out) {
      // the founder on his plinth
      const top = box(out, 'stone', cx, gy, 1.6, 0.8);
      box(out, 'stone', cx, top, 0.6, 1.6, 'statue2');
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
