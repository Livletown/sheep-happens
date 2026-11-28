/**
 * Ground tile painting: base dirt + grass, then every ground layer (craters, scorch, ash, puddles,
 * ice sheets, ink, acid, soap foam, fulgurite, mycelium + mushrooms + morels, rubble and litter).
 * Runs only when a tile is (re)built, never per frame.
 */
import { hash01 } from '../core/rng';
import { RES } from '../entities/terrain';
import { LITTER_MAX, L_CHIP, L_SHARD, L_WOOL, L_FEATHER, L_CASING, L_CONFETTI, type Ground } from '../entities/ground';
import { COLORS } from '../fx/particles';
import { strainDef, PUFFBALL, CORDYCEPS, COPRIN, AMADOU, ARMILLAIRE } from '../data/fungi';
import { mix } from './colors';
import { isIndoor, roomAt } from '../core/world';
import { BUILDINGS } from '../data/buildings';
import { sectionAt, pavedAt } from '../data/sections';

/** the town is paved: asphalt on a bed of dark gravel */
export const ASPHALT = '#4b4d52', ASPHALT_LIGHT = '#5d6066', GRAVEL = '#55524f', GRAVEL_DARK = '#46433f';
const paved = (i: number): boolean => !isIndoor(i * RES) && pavedAt(i * RES);
/** colours of the grass band / road per kind of ground */
const SURFACE: Record<string, string> = { asphalt: '#4b4d52', concrete: '#9a9a94', grass: '#6fbf4a', forest: '#4a8a3a', rock: '#8a8178', lawn: '#7fcf55' };
const SOIL: Record<string, string> = { asphalt: '#55524f', concrete: '#6b6862', grass: '#9a6b43', forest: '#5e4630', rock: '#6b625a', lawn: '#9a6b43' };
import type { Game } from '../game';

export const GRASS = '#6fbf4a', GRASS_DARK = '#4e9a33', DIRT = '#9a6b43', DIRT_DARK = '#7c5232';
const BURNT = '#2f2722', ACIDGRASS = '#b9b24a', LUSH = '#4fd13a';

const grassCache = new Map<number, string>();
function grassColor(scorch: number, acid: number, lush: number, ice: number): string {
  const q = (v: number) => Math.min(4, Math.floor(v * 4.99));
  const key = q(scorch) + 5 * (q(acid) + 5 * (q(lush) + 5 * q(ice)));
  let c = grassCache.get(key);
  if (c) return c;
  c = GRASS;
  if (lush > 0.05) c = mix(c, LUSH, Math.min(1, lush) * 0.7);
  if (acid > 0.05) c = mix(c, ACIDGRASS, Math.min(1, acid * 1.5) * 0.8);
  if (scorch > 0.05) c = mix(c, BURNT, Math.min(1, scorch) * 0.9);
  if (ice > 0.1) c = mix(c, '#dff4ff', Math.min(1, ice) * 0.7);
  grassCache.set(key, c);
  return c;
}

/** Paint cells a..b (inclusive height samples) into a context already in world transform. */
export function paintGround(x: CanvasRenderingContext2D, g: Game, a: number, b: number, tileBot: number): void {
  const h = g.terrain.heights;
  const gr: Ground = g.ground;
  const surf = (xx: number) => g.terrain.groundAt(xx);
  // dirt (the colour of the place's soil)
  x.fillStyle = SOIL[sectionAt(Math.max(0, a) * RES).ground] ?? DIRT;
  x.beginPath();
  x.moveTo(a * RES, tileBot - 1);
  for (let j = a; j <= b; j++) x.lineTo(j * RES, h[j]!);
  x.lineTo(b * RES, tileBot - 1);
  x.closePath();
  x.fill();
  // pebbles
  x.fillStyle = DIRT_DARK;
  for (let j = a; j <= b; j++) {
    for (let q = 0; q < 2; q++) {
      const px = j * RES + hash01(j, q) * RES, py = h[j]! - 0.5 - hash01(j, q + 9) * 2.4;
      x.beginPath();
      x.ellipse(px, py, 0.07 + hash01(j, q + 3) * 0.06, 0.05, 0, 0, Math.PI * 2);
      x.fill();
    }
  }
  const c0 = Math.max(0, a), c1 = Math.min(gr.n - 1, b);
  // the town: gravel under the road instead of earth
  if (paved(c0)) {
    let e = c0;
    while (e < c1 && paved(e + 1)) e++;
    x.fillStyle = GRAVEL;
    x.beginPath();
    x.moveTo(c0 * RES, tileBot - 1);
    for (let j = c0; j <= e + 1; j++) x.lineTo(j * RES, h[j]!);
    x.lineTo((e + 1) * RES, tileBot - 1);
    x.closePath();
    x.fill();
    x.fillStyle = GRAVEL_DARK;
    for (let j = c0; j <= e; j++) {
      for (let q = 0; q < 3; q++) {
        const px = j * RES + hash01(j, q + 30) * RES, py = h[j]! - 0.45 - hash01(j, q + 31) * 2.4;
        x.fillRect(px, py, 0.06, 0.05);
      }
    }
  }
  // under the surface: wet soil, craters, fulgurite, mycelium threads
  for (let i = c0; i <= c1; i++) {
    const x0 = i * RES, x1 = x0 + RES, xm = x0 + RES / 2;
    const y0 = h[i]!, y1 = h[i + 1] ?? y0, ym = (y0 + y1) / 2;
    const wet = gr.wet[i]!, cr = gr.crater[i]!;
    if (wet > 0.08) {
      x.fillStyle = `rgba(60,35,20,${Math.min(0.45, wet * 0.5)})`;
      x.beginPath();
      x.moveTo(x0, y0);
      x.lineTo(x1, y1);
      x.lineTo(x1, y1 - 0.25 - wet * 0.4);
      x.lineTo(x0, y0 - 0.25 - wet * 0.4);
      x.closePath();
      x.fill();
    }
    if (cr > 0.04) {
      // a blackened bowl in the soil: the ground was hit hard here
      const d = 0.12 + cr * 0.45;
      x.fillStyle = mix(DIRT_DARK, '#2b211b', Math.min(1, cr * 1.2));
      x.beginPath();
      x.moveTo(x0, y0 + 0.01);
      x.quadraticCurveTo(xm, ym - d * 1.6, x1, y1 + 0.01);
      x.closePath();
      x.fill();
      x.strokeStyle = 'rgba(30,22,18,0.55)';
      x.lineWidth = 0.025;
      x.beginPath();
      for (let k = 0; k < 2; k++) {
        const sx = x0 + hash01(i, k + 40) * RES, sy = surf(sx) - 0.05;
        x.moveTo(sx, sy);
        x.lineTo(sx + (hash01(i, k + 41) - 0.5) * 0.5, sy - d - 0.2 * hash01(i, k + 42));
      }
      x.stroke();
    }
    if (gr.glass[i]! > 0.05) {
      // fulgurite: lightning-fused glass branching into the soil
      const gl = gr.glass[i]!;
      x.strokeStyle = 'rgba(214,240,255,0.9)';
      x.lineWidth = 0.035 + gl * 0.03;
      x.beginPath();
      let px = xm, py = ym - 0.02;
      x.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        px += (hash01(i, k + 60) - 0.5) * 0.3;
        py -= 0.12 + gl * 0.25;
        x.lineTo(px, py);
        if (k === 1) {
          x.moveTo(px, py);
          x.lineTo(px + 0.18, py - 0.15);
          x.moveTo(px, py);
        }
      }
      x.stroke();
    }
    if (gr.myc[i]! > 0.08) {
      const m = gr.myc[i]!;
      const sd = strainDef(gr.mycStrain[i]!);
      x.strokeStyle = gr.mycStrain[i] === ARMILLAIRE ? 'rgba(40,28,18,0.7)' : 'rgba(255,250,240,0.75)';
      x.lineWidth = 0.02;
      x.beginPath();
      const n = 1 + Math.round(m * 3);
      for (let k = 0; k < n; k++) {
        const sx = x0 + hash01(i, k + 80) * RES, sy = surf(sx) - 0.08 - hash01(i, k + 81) * 0.5 * m;
        x.moveTo(sx, sy);
        x.quadraticCurveTo(sx + 0.15, sy - 0.1, sx + 0.3 * (hash01(i, k + 82) - 0.3), sy - 0.15 - m * 0.2);
      }
      x.stroke();
      void sd;
    }
  }
  // grass band, cell by cell (burnt, acid-yellowed, lush, frosted; gone in craters)
  x.lineJoin = 'round';
  x.lineCap = 'butt';
  for (let i = c0; i <= c1; i++) {
    const y0 = h[i]!, y1 = h[i + 1] ?? y0;
    if (paved(i)) {
      // the road: asphalt (or the harbour's concrete) with a light kerb line and white dashes
      const sc = gr.scorch[i]!, ac = gr.acid[i]!;
      const base = SURFACE[sectionAt(i * RES).ground]!;
      x.fillStyle = sc > 0.3 ? mix(base, '#1d1b1a', Math.min(0.7, sc)) : ac > 0.2 ? mix(base, '#8a9a5a', ac * 0.4) : base;
      x.fillRect(i * RES - 0.01, y0 - 0.34, RES + 0.02, 0.34);
      x.fillStyle = ASPHALT_LIGHT;
      x.fillRect(i * RES - 0.01, y0 - 0.06, RES + 0.02, 0.06);
      if (i % 4 === 0 && gr.crater[i]! < 0.3) {
        x.fillStyle = 'rgba(240,240,230,0.75)';
        x.fillRect(i * RES + 0.1, y0 - 0.2, RES * 0.9, 0.05);
      }
      if (gr.crater[i]! > 0.3) {
        // a pothole
        x.fillStyle = '#2b2a28';
        x.beginPath();
        x.ellipse(i * RES + RES / 2, y0 - 0.05, RES * 0.55, 0.12 + gr.crater[i]! * 0.15, 0, Math.PI, 0, true);
        x.fill();
      }
      continue;
    }
    if (isIndoor(i * RES)) {
      // a building's wooden floor (a cave / mine: rock)
      const b = g.rooms.building(roomAt(i * RES));
      const cave = !!b && !!b.bid && BUILDINGS[b.bid].interior === 'cave';
      x.fillStyle = cave ? ((i & 3) === 0 ? '#4a443e' : '#57504a') : (i & 3) === 0 ? '#7a5634' : '#8b6340';
      x.fillRect(i * RES - 0.01, y0 - 0.32, RES + 0.02, 0.32);
      x.fillStyle = 'rgba(40,25,15,0.5)';
      x.fillRect(i * RES, y0 - 0.32, 0.02, 0.32);
      continue;
    }
    const cr = gr.crater[i]!;
    const gk = sectionAt(i * RES).ground;
    const gc = grassColor(gr.scorch[i]!, gr.acid[i]!, gr.lush[i]!, gr.ice[i]!);
    // forests are darker, lawns brighter, rock has no grass (only where life came back)
    const tinted = gc === GRASS && gk !== 'grass' ? (gk === 'rock' && gr.lush[i]! < 0.2 ? SURFACE.rock! : SURFACE[gk]!) : gc;
    x.strokeStyle = cr > 0.35 ? mix(DIRT_DARK, '#2b211b', 0.6) : tinted;
    x.lineWidth = cr > 0.35 ? 0.16 : 0.32 + gr.lush[i]! * 0.06;
    x.beginPath();
    x.moveTo(i * RES - 0.01, y0 - 0.1);
    x.lineTo((i + 1) * RES + 0.01, y1 - 0.1);
    x.stroke();
  }
  x.strokeStyle = GRASS_DARK;
  x.lineWidth = 0.06;
  x.globalAlpha = 0.8;
  x.beginPath();
  let pen = false;
  for (let j = a; j <= b; j++) {
    if (paved(j) || isIndoor(j * RES)) {
      pen = false;
      continue;
    }
    if (!pen) x.moveTo(j * RES, h[j]! - 0.27);
    else x.lineTo(j * RES, h[j]! - 0.27);
    pen = true;
  }
  x.stroke();
  x.globalAlpha = 1;
  // tufts and flowers
  for (let j = a; j <= b; j++) {
    const i = Math.min(gr.n - 1, Math.max(0, j));
    if (isIndoor(i * RES)) continue;
    const sc = gr.scorch[i]!, lu = gr.lush[i]!;
    // on the road only weeds pushing through the cracks where the ground got fertile
    if (paved(i) && lu < 0.2) continue;
    if (gr.crater[i]! > 0.3 || sc > 0.6) continue;
    if (hash01(j, 77) < 0.5 - lu * 0.4) continue;
    const px = j * RES + hash01(j, 78) * RES, py = surf(px);
    x.strokeStyle = grassColor(sc, gr.acid[i]!, lu, gr.ice[i]!) === GRASS ? GRASS_DARK : mix(grassColor(sc, gr.acid[i]!, lu, gr.ice[i]!), '#000000', 0.25);
    x.lineWidth = 0.04;
    const tall = 1 + lu * 0.8;
    x.beginPath();
    x.moveTo(px - 0.06, py);
    x.lineTo(px - 0.1, py + 0.16 * tall);
    x.moveTo(px, py);
    x.lineTo(px + 0.02, py + 0.2 * tall);
    x.moveTo(px + 0.06, py);
    x.lineTo(px + 0.12, py + 0.14 * tall);
    x.stroke();
    if (lu > 0.35 && hash01(j, 79) < lu) {
      // ash fertilised the meadow: flowers
      x.fillStyle = ['#ffd84d', '#ff7aa8', '#ffffff', '#b98cff'][Math.floor(hash01(j, 80) * 4)]!;
      x.beginPath();
      x.arc(px + 0.02, py + 0.22 * tall, 0.045, 0, Math.PI * 2);
      x.fill();
    }
  }
  // surface layers
  for (let i = c0; i <= c1; i++) {
    const x0 = i * RES, x1 = x0 + RES;
    const y0 = h[i]!, y1 = h[i + 1] ?? y0;
    const band = (col: string, th: number, off = 0): void => {
      x.fillStyle = col;
      x.beginPath();
      x.moveTo(x0 - 0.01, y0 + off - 0.02);
      x.lineTo(x1 + 0.01, y1 + off - 0.02);
      x.lineTo(x1 + 0.01, y1 + off + th);
      x.lineTo(x0 - 0.01, y0 + off + th);
      x.closePath();
      x.fill();
    };
    const rub = gr.rubble[i]!;
    if (rub > 0.02) {
      x.fillStyle = '#8a7f74';
      x.beginPath();
      x.moveTo(x0 - 0.05, y0 - 0.02);
      x.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + rub * 0.5, x1 + 0.05, y1 - 0.02);
      x.closePath();
      x.fill();
    }
    const pw = gr.powder[i]!;
    if (pw > 0.03) {
      // a little heap of what the acid ate (sawdust, lime, rust, bone meal...)
      x.fillStyle = COLORS[gr.powderCol[i]!] ?? '#d8d0c0';
      x.beginPath();
      x.moveTo(x0 - 0.06, y0 - 0.02);
      x.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 0.04 + pw * 0.38, x1 + 0.06, y1 - 0.02);
      x.closePath();
      x.fill();
      x.fillStyle = 'rgba(0,0,0,0.12)';
      for (let k = 0; k < 2; k++) {
        const sx = x0 + hash01(i, k + 220) * RES;
        x.fillRect(sx, surf(sx) + 0.01 + hash01(i, k + 221) * pw * 0.2, 0.03, 0.02);
      }
    }
    const bl = gr.blood[i]!;
    if (bl > 0.03) {
      band(bl > 0.25 ? `rgba(150,12,18,${Math.min(0.9, 0.45 + bl)})` : `rgba(110,30,22,${Math.min(0.8, 0.35 + bl * 2)})`, 0.02 + bl * 0.07);
      x.fillStyle = 'rgba(255,255,255,0.3)';
      x.fillRect(x0 + 0.12, (y0 + y1) / 2 + 0.02 + bl * 0.05, 0.1, 0.015);
    }
    const ash = gr.ash[i]!;
    if (ash > 0.03) {
      band(`rgba(150,145,140,${Math.min(0.95, 0.4 + ash)})`, 0.03 + ash * 0.16);
      x.fillStyle = '#6d6864';
      for (let k = 0; k < 3; k++) {
        const sx = x0 + hash01(i, k + 100) * RES;
        x.fillRect(sx, surf(sx) + 0.01 + hash01(i, k + 101) * ash * 0.12, 0.04, 0.025);
      }
    }
    const ink = gr.ink[i]!;
    if (ink > 0.04) {
      band(`rgba(20,20,28,${Math.min(0.95, 0.35 + ink)})`, 0.03 + ink * 0.1);
      x.fillStyle = 'rgba(255,255,255,0.35)';
      x.fillRect(x0 + 0.1, (y0 + y1) / 2 + ink * 0.08, 0.15, 0.02);
    }
    const acid = gr.acid[i]!;
    if (acid > 0.05) {
      band(`rgba(127,207,58,${Math.min(0.85, 0.3 + acid)})`, 0.03 + acid * 0.08);
      x.strokeStyle = 'rgba(212,255,122,0.8)';
      x.lineWidth = 0.015;
      x.beginPath();
      const bx = x0 + hash01(i, 120) * RES;
      x.arc(bx, surf(bx) + 0.08, 0.035, 0, Math.PI * 2);
      x.stroke();
    }
    const wet = gr.wet[i]!;
    if (wet > 0.3) {
      band(`rgba(74,154,224,${Math.min(0.85, wet)})`, 0.02 + (wet - 0.3) * 0.16);
      x.fillStyle = 'rgba(255,255,255,0.6)';
      x.fillRect(x0 + 0.08, (y0 + y1) / 2 + 0.03 + (wet - 0.3) * 0.1, 0.2, 0.02);
    }
    const ice = gr.ice[i]!;
    if (ice > 0.08) {
      band(`rgba(225,245,255,${Math.min(0.95, 0.4 + ice)})`, 0.03 + ice * 0.1);
      x.strokeStyle = '#ffffff';
      x.lineWidth = 0.02;
      x.beginPath();
      x.moveTo(x0 + 0.05, (y0 + y1) / 2 + 0.03 + ice * 0.08);
      x.lineTo(x0 + 0.3, (y0 + y1) / 2 + 0.03 + ice * 0.08);
      x.stroke();
    }
    const soap = gr.soap[i]!;
    if (soap > 0.06) {
      x.fillStyle = 'rgba(250,252,255,0.9)';
      x.strokeStyle = 'rgba(160,200,230,0.8)';
      x.lineWidth = 0.012;
      for (let k = 0; k < 2 + soap * 4; k++) {
        const sx = x0 + hash01(i, k + 140) * RES, r = 0.03 + hash01(i, k + 141) * 0.05 * (0.5 + soap);
        x.beginPath();
        x.arc(sx, surf(sx) + r * 0.8, r, 0, Math.PI * 2);
        x.fill();
        x.stroke();
      }
    }
    // mycelium fruiting on the surface: fuzz + little caps of the strain + morels in ash
    const m = gr.myc[i]!;
    if (m > 0.3) {
      const strain = gr.mycStrain[i]!;
      const sd = strainDef(strain);
      x.fillStyle = 'rgba(255,252,245,0.8)';
      x.fillRect(x0, (y0 + y1) / 2 - 0.01, RES, 0.035);
      if (m > 0.55) {
        const n = m > 0.85 ? 2 : 1;
        for (let k = 0; k < n; k++) {
          const sx = x0 + (0.2 + 0.6 * hash01(i, k + 160)) * RES;
          drawMiniShroom(x, strain, sx, surf(sx), 0.07 + 0.05 * hash01(i, k + 161), sd.cap, sd.capDark, sd.stem);
        }
      }
    }
    const mo = gr.morels[i]!;
    for (let k = 0; k < mo; k++) {
      const sx = x0 + (0.15 + 0.7 * hash01(i, k + 180)) * RES;
      drawMorel(x, sx, surf(sx), 0.09 + 0.04 * hash01(i, k + 181));
    }
    // litter
    const ln = gr.litterN[i]!;
    for (let k = 0; k < ln; k++) {
      const col = COLORS[gr.litterCol[i * LITTER_MAX + k]!] ?? '#888888';
      const kind = gr.litterKind[i * LITTER_MAX + k]!;
      const sx = x0 + hash01(i * 13 + k, 200) * RES, sy = surf(sx);
      const rot = hash01(i * 13 + k, 201) * Math.PI;
      x.fillStyle = col;
      if (kind === L_WOOL) {
        x.beginPath();
        x.arc(sx, sy + 0.05, 0.07, 0, Math.PI * 2);
        x.arc(sx + 0.07, sy + 0.04, 0.05, 0, Math.PI * 2);
        x.fill();
      } else if (kind === L_FEATHER) {
        x.beginPath();
        x.ellipse(sx, sy + 0.03, 0.1, 0.03, rot * 0.3, 0, Math.PI * 2);
        x.fill();
      } else if (kind === L_CASING) {
        x.save();
        x.translate(sx, sy + 0.02);
        x.rotate(rot * 0.2);
        x.fillRect(-0.035, -0.015, 0.07, 0.03);
        x.restore();
      } else if (kind === L_CONFETTI) {
        x.fillRect(sx, sy + 0.01, 0.06, 0.035);
      } else {
        const s = kind === L_CHIP ? 0.08 : 0.05;
        x.beginPath();
        x.moveTo(sx - s, sy);
        x.lineTo(sx + s * Math.cos(rot), sy + s * 0.6);
        x.lineTo(sx + s, sy);
        x.closePath();
        x.fill();
        void L_SHARD;
      }
    }
  }
}

/** A tiny mushroom of a strain, standing on the ground at (x, y). */
export function drawMiniShroom(x: CanvasRenderingContext2D, strain: number, px: number, py: number, s: number, cap: string, dark: string, stem: string): void {
  x.lineWidth = 0.015;
  x.strokeStyle = dark;
  if (strain === PUFFBALL) {
    x.fillStyle = cap;
    x.beginPath();
    x.arc(px, py + s * 0.9, s * 0.9, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    return;
  }
  if (strain === CORDYCEPS) {
    x.strokeStyle = cap;
    x.lineWidth = s * 0.35;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + s * 0.5, py + s * 1.2, px + s * 0.2, py + s * 2.2);
    x.stroke();
    x.lineCap = 'butt';
    return;
  }
  if (strain === COPRIN) {
    // shaggy ink cap: tall white bell with a black dripping rim
    x.fillStyle = stem;
    x.fillRect(px - s * 0.12, py, s * 0.24, s * 0.8);
    x.fillStyle = cap;
    x.beginPath();
    x.ellipse(px, py + s * 1.3, s * 0.42, s * 0.8, 0, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = dark;
    x.fillRect(px - s * 0.42, py + s * 0.5, s * 0.84, s * 0.18);
    return;
  }
  if (strain === AMADOU) {
    x.fillStyle = cap;
    x.beginPath();
    x.ellipse(px, py + s * 0.3, s * 0.9, s * 0.35, 0, 0, Math.PI, true);
    x.fill();
    x.stroke();
    return;
  }
  x.fillStyle = stem;
  x.fillRect(px - s * 0.18, py, s * 0.36, s * 0.9);
  x.fillStyle = cap;
  x.beginPath();
  x.ellipse(px, py + s * 0.9, s * 0.75, s * 0.42, 0, Math.PI, 0, true);
  x.closePath();
  x.fill();
  x.stroke();
}

/** Morel (morille): honeycombed cone that pops up where mycelium meets ash after a fire. */
export function drawMorel(x: CanvasRenderingContext2D, px: number, py: number, s: number): void {
  x.fillStyle = '#f2e6cc';
  x.fillRect(px - s * 0.25, py, s * 0.5, s * 0.8);
  x.fillStyle = '#8a6a3e';
  x.strokeStyle = '#4d3a20';
  x.lineWidth = 0.012;
  x.beginPath();
  x.moveTo(px - s * 0.45, py + s * 0.75);
  x.quadraticCurveTo(px - s * 0.5, py + s * 2, px, py + s * 2.4);
  x.quadraticCurveTo(px + s * 0.5, py + s * 2, px + s * 0.45, py + s * 0.75);
  x.closePath();
  x.fill();
  x.stroke();
  x.strokeStyle = '#4d3a20';
  x.beginPath();
  for (let k = 1; k <= 3; k++) {
    const yy = py + s * (0.75 + k * 0.4);
    x.moveTo(px - s * 0.4, yy);
    x.lineTo(px + s * 0.4, yy + s * 0.1);
  }
  x.moveTo(px, py + s * 0.8);
  x.lineTo(px, py + s * 2.3);
  x.stroke();
}
