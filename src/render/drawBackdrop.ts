/**
 * The town behind the street (entities/backdrop.ts): tall buildings hiding the horizon, and trees,
 * benches, lamps, a fountain and carts in front of them. Drawn behind the ground tiles in world
 * space, slightly hazy so they read as "behind". The look follows the state: fire in the windows,
 * soot and charred shells, rot crusts and fungi, frost and icicles, damp, acid streaks and holes,
 * blown-out glass, flickering lights, fallen trees, broken benches.
 */
import { hash01 } from '../core/rng';
import { strainDef } from '../data/fungi';
import { BUILDINGS } from '../data/buildings';
import { SHELL_MIN } from '../data/backdrop';
import { windowGrid, windowPos, type BackItem } from '../entities/backdrop';
import type { Game } from '../game';
import type { Renderer } from './renderer';
import { mix } from './colors';
import { drawMiniShroom } from './drawGround';
import { drawMerule } from './drawFungi';

const HAZE = '#cfe3ec';
/** buildings with brick walls (the others are plastered) */
const BRICK = new Set(['police', 'tenement', 'warehouse', 'warehouse2', 'barn', 'powerhouse', 'pawnshop', 'fireworks', 'house', 'bank', 'cafe']);
const LEAF = ['#6ea95a', '#5f9e52', '#7ab565'];
const P = { x: 0, y: 0 };

/** Tint a base colour by the item's state, then haze it. */
function tone(c: string, it: BackItem, haze: number): string {
  let o = c;
  if (it.burnt > 0.05) o = mix(o, '#2b2420', Math.min(0.85, it.burnt * 0.9));
  if (it.soot > 0.05) o = mix(o, '#4a4442', it.soot * 0.35);
  if (it.rot > 0.1) o = mix(o, '#7a4a26', it.rot * 0.45);
  if (it.wet > 0.1) o = mix(o, '#3d6f9e', it.wet * 0.18);
  if (it.frost > 0.1) o = mix(o, '#eef8ff', it.frost * 0.55);
  if (it.acid > 0.1) o = mix(o, '#9fd35a', it.acid * 0.3);
  return mix(o, HAZE, haze);
}

export function drawBackdrop(R: Renderer, g: Game): void {
  const ctx = R.ctx, cam = R.cam;
  const left = cam.x - cam.halfW - 8, right = cam.x + cam.halfW + 8;
  R.xfWorld();
  ctx.lineJoin = 'round';
  const door = g.doorHere();
  for (const it of g.backdrop.items) {
    if (it.x + it.w / 2 + it.h < left || it.x - it.w / 2 - it.h > right) continue;
    switch (it.kind) {
      case 'building': drawBuilding(R, g, it, door === it); break;
      case 'tree': drawTree(R, it); break;
      case 'bench': drawBench(R, it); break;
      case 'lamp': drawLamp(R, it); break;
      case 'fountain': drawFountain(R, it); break;
      case 'icecart': drawIceCart(R, it); break;
      case 'haycart': drawHayCart(R, it); break;
      case 'haystack': drawHaystack(R, it); break;
      case 'scarecrow': drawScarecrow(R, it); break;
      case 'fence': drawFence(R, it); break;
    }
  }
}

/** Text in world space (the world transform is y-up, so text is drawn in screen space). */
function worldText(R: Renderer, text: string, x: number, y: number, sizeM: number, fill: string): void {
  const ctx = R.ctx, cam = R.cam;
  ctx.save();
  ctx.setTransform(R.k, 0, 0, R.k, 0, 0);
  ctx.font = `900 ${Math.max(6, sizeM * cam.ppm)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fill;
  ctx.fillText(text, cam.toScreenX(x), cam.toScreenY(y));
  ctx.restore();
}

/** A rock face: irregular, layered, with a cave mouth (cave) or a timbered mine entrance. */
function drawRock(R: Renderer, g: Game, it: BackItem, doorLit: boolean): void {
  const ctx = R.ctx;
  const def = BUILDINGS[it.bid ?? 'cliff'];
  const x0 = it.x - it.w / 2 - 0.6, x1 = it.x + it.w / 2 + 0.6, b = it.base - 1.5, top = it.base + it.h;
  ctx.fillStyle = tone(def.wall, it, 0.25);
  ctx.strokeStyle = tone('#3d3833', it, 0.2);
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.moveTo(x0, b);
  const n = 9;
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const hy = top - (0.5 - Math.abs(u - 0.5)) * 0 - hash01(it.seed, k) * 2.2 - (k === 0 || k === n ? it.h * 0.35 : 0);
    ctx.lineTo(x0 + (x1 - x0) * u, hy);
  }
  ctx.lineTo(x1, b);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // strata and cracks
  ctx.strokeStyle = tone('#5a534b', it, 0.2);
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  for (let k = 1; k < 5; k++) {
    const yy = it.base + (it.h * k) / 5.5;
    ctx.moveTo(x0 + 0.5, yy + hash01(it.seed, k + 20) * 0.4);
    ctx.quadraticCurveTo(it.x, yy - 0.5 + hash01(it.seed, k + 21), x1 - 0.5, yy + hash01(it.seed, k + 22) * 0.4);
  }
  ctx.stroke();
  // a bit of grass and moss on top
  ctx.fillStyle = tone('#5d8a3a', it, 0.25);
  for (let k = 0; k < 5; k++) {
    ctx.beginPath();
    ctx.ellipse(x0 + (x1 - x0) * (0.1 + 0.2 * k), top - 1.2 - hash01(it.seed, k) * 1.4, 0.8, 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (it.room >= 0) {
    const dx = it.doorX, gy = g.terrain.groundAt(dx);
    // the mouth: a dark arch (a mine has a timber frame and a lantern)
    ctx.fillStyle = '#0f0d0c';
    ctx.beginPath();
    ctx.moveTo(dx - 1.1, gy - 0.1);
    ctx.lineTo(dx - 1.1, gy + 1.7);
    ctx.quadraticCurveTo(dx, gy + 3.1, dx + 1.1, gy + 1.7);
    ctx.lineTo(dx + 1.1, gy - 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = doorLit ? '#ffe066' : def.id === 'minehead' ? '#6b4a2e' : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = def.id === 'minehead' ? 0.22 : doorLit ? 0.14 : 0.08;
    ctx.stroke();
    if (def.id === 'minehead') {
      ctx.fillStyle = '#ffcf5a';
      ctx.beginPath();
      ctx.arc(dx + 1.35, gy + 2.2, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,207,90,0.25)';
      ctx.beginPath();
      ctx.arc(dx + 1.35, gy + 2.2, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (def.sign) {
      ctx.fillStyle = '#6b4a2e';
      ctx.fillRect(dx - 0.9, gy + 3.1, 1.8, 0.55);
      worldText(R, def.sign, dx, gy + 3.37, 0.38, '#fffaf0');
      R.xfWorld();
    }
  }
  wallDetails(R, it, x0, x1, it.base, top - 1);
  if (it.fire > 0.3) R.flame(it.x, top - 2, 0.6, 1.2 * it.fire, it.seed);
}

/** A harbour crane: a lattice tower and its jib with a hook. */
function drawCrane(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  const b = it.base - 1, top = it.base + it.h * (1 - it.burnt * 0.2);
  const col = tone('#e0a030', it, 0.25);
  ctx.strokeStyle = col;
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  const w = 1.2;
  ctx.moveTo(it.x - w / 2, b);
  ctx.lineTo(it.x - w / 2, top);
  ctx.moveTo(it.x + w / 2, b);
  ctx.lineTo(it.x + w / 2, top);
  for (let y = b; y < top - 1; y += 1.2) {
    ctx.moveTo(it.x - w / 2, y);
    ctx.lineTo(it.x + w / 2, y + 1.2);
    ctx.moveTo(it.x + w / 2, y);
    ctx.lineTo(it.x - w / 2, y + 1.2);
  }
  // the jib, slowly turning in the wind
  const sw = Math.sin(t * 0.15 + it.seed) * 0.5;
  ctx.moveTo(it.x - 2.5, top);
  ctx.lineTo(it.x + 7 + sw, top);
  ctx.moveTo(it.x, top + 1.2);
  ctx.lineTo(it.x + 7 + sw, top);
  ctx.moveTo(it.x, top + 1.2);
  ctx.lineTo(it.x - 2.5, top);
  ctx.stroke();
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(it.x + 5 + sw, top);
  ctx.lineTo(it.x + 5 + sw, top - 4);
  ctx.stroke();
  ctx.fillStyle = tone('#3b3f45', it, 0.25);
  ctx.fillRect(it.x - 2.6, top - 0.6, 1.2, 0.6);
  ctx.fillRect(it.x + 4.8 + sw, top - 4.3, 0.4, 0.3);
  ctx.fillStyle = tone('#5d6470', it, 0.25);
  ctx.fillRect(it.x - 0.7, top - 1.2, 1.4, 1.0);
}

function drawBuilding(R: Renderer, g: Game, it: BackItem, doorLit: boolean): void {
  const ctx = R.ctx, t = R.time;
  const def = BUILDINGS[it.bid ?? 'townhouse'];
  if (def.roof === 'rock') return drawRock(R, g, it, doorLit);
  if (def.roof === 'crane') return drawCrane(R, it);
  const haze = 0.3;
  // a burnt or gutted building loses its roof and top edge but stays a tall shell
  const gut = Math.max(it.burnt, Math.min(1, it.damage) * 0.7);
  const H = it.h * (1 - (1 - SHELL_MIN) * gut) * (1 - it.rot * 0.05);
  const x0 = it.x - it.w / 2, x1 = it.x + it.w / 2, b = it.base - 1.5, top = it.base + H;
  const wall = tone(def.wall, it, haze), trim = tone(def.trim, it, haze);
  const out = tone('#4a4038', it, 0.35);
  ctx.lineWidth = 0.06;
  ctx.strokeStyle = out;
  // facade (jagged top once gutted)
  ctx.fillStyle = wall;
  ctx.beginPath();
  ctx.moveTo(x0, b);
  ctx.lineTo(x1, b);
  if (gut > 0.3) {
    const n = 7;
    for (let k = n; k >= 0; k--) ctx.lineTo(x0 + (it.w * k) / n, top - hash01(it.seed, k) * gut * 1.4);
  } else {
    ctx.lineTo(x1, top);
    ctx.lineTo(x0, top);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // the wall's texture: brick for the older houses, plaster for the rest
  const pat = R.tex.pattern(BRICK.has(def.id) ? 'brick' : 'plaster', BRICK.has(def.id) ? 2 : 3);
  if (pat) {
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = pat;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // roof (gone when burnt / gutted)
  if (gut < 0.55) {
    ctx.fillStyle = tone(def.roofColor, it, haze);
    ctx.beginPath();
    switch (def.roof) {
      case 'gable':
        ctx.moveTo(x0 - 0.3, top);
        ctx.lineTo(x1 + 0.3, top);
        ctx.lineTo(it.x, top + Math.min(3, it.w * 0.32) * it.cover);
        break;
      case 'spire': {
        ctx.moveTo(x0 - 0.2, top);
        ctx.lineTo(x1 + 0.2, top);
        ctx.lineTo(it.x + it.w * 0.18, top + 1.2);
        ctx.lineTo(it.x + it.w * 0.18, top + 2.6);
        ctx.lineTo(it.x, top + 2.6 + 3.2 * it.cover);
        ctx.lineTo(it.x - it.w * 0.18, top + 2.6);
        ctx.lineTo(it.x - it.w * 0.18, top + 1.2);
        break;
      }
      case 'sawtooth': {
        ctx.moveTo(x0, top);
        const n = Math.max(2, Math.round(it.w / 3));
        for (let k = 0; k < n; k++) {
          const a = x0 + (it.w * k) / n;
          ctx.lineTo(a, top + 1.2 * it.cover);
          ctx.lineTo(a + it.w / n, top);
        }
        break;
      }
      case 'dome':
        ctx.moveTo(x0, top);
        ctx.quadraticCurveTo(it.x, top + it.w * 0.75, x1, top);
        break;
      case 'mill':
        ctx.moveTo(x0 - 0.3, top);
        ctx.lineTo(x1 + 0.3, top);
        ctx.lineTo(it.x, top + 1.8);
        break;
      case 'clock':
        ctx.moveTo(x0 - 0.2, top);
        ctx.lineTo(x1 + 0.2, top);
        ctx.lineTo(it.x, top + 2.4 * it.cover);
        break;
      default:
        ctx.rect(x0 - 0.15, top, it.w + 0.3, 0.45); // parapet
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (def.roof === 'mill' && it.burnt < 0.8) {
      // the windmill's sails turn (faster with an explosion's wind, not at all once burnt)
      const hx = it.x, hy = top + 0.6, a0 = t * 0.6 + it.seed;
      ctx.strokeStyle = tone('#6b5a44', it, haze);
      ctx.fillStyle = tone('#f2ead8', it, haze);
      ctx.lineWidth = 0.14;
      for (let k = 0; k < 4; k++) {
        const a = a0 + (k * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + ca * 4.2, hy + sa * 4.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(hx + ca * 1.2 - sa * 0.1, hy + sa * 1.2 + ca * 0.1);
        ctx.lineTo(hx + ca * 4.1 - sa * 0.1, hy + sa * 4.1 + ca * 0.1);
        ctx.lineTo(hx + ca * 4.1 - sa * 0.8, hy + sa * 4.1 + ca * 0.8);
        ctx.lineTo(hx + ca * 1.2 - sa * 0.6, hy + sa * 1.2 + ca * 0.6);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (def.roof === 'clock') {
      ctx.fillStyle = tone('#f4ecdc', it, haze);
      ctx.beginPath();
      ctx.arc(it.x, top - 1.6, 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = out;
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(it.x, top - 1.6);
      ctx.lineTo(it.x + Math.sin(t * 0.05) * 0.9, top - 1.6 + Math.cos(t * 0.05) * 0.9);
      ctx.moveTo(it.x, top - 1.6);
      ctx.lineTo(it.x + Math.sin(t * 0.6) * 0.6, top - 1.6 + Math.cos(t * 0.6) * 0.6);
      ctx.stroke();
    }
    if (it.frost > 0.3) {
      ctx.fillStyle = 'rgba(250,253,255,0.9)';
      ctx.fillRect(x0 - 0.3, top - 0.05, it.w + 0.6, 0.18 * it.frost);
    }
  }
  // cornice + ground-floor band
  ctx.fillStyle = trim;
  ctx.fillRect(x0, it.base + 2.75, it.w, 0.25);
  if (def.roof === 'dome') {
    // a silo: steel rings and a ladder, no windows
    ctx.strokeStyle = tone('#8a9096', it, haze);
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    for (let yy = it.base + 1; yy < top; yy += 1.3) {
      ctx.moveTo(x0, yy);
      ctx.lineTo(x1, yy);
    }
    ctx.moveTo(x1 - 0.5, it.base);
    ctx.lineTo(x1 - 0.5, top);
    ctx.moveTo(x1 - 0.2, it.base);
    ctx.lineTo(x1 - 0.2, top);
    ctx.stroke();
    wallDetails(R, it, x0, x1, it.base, top);
    if (it.fire > 0.3) R.flame(it.x, top - 1, 0.6, 1.5 * it.fire, it.seed);
    return;
  }
  // windows on the floors
  const { cols, rows } = windowGrid(it);
  const fireRows = it.fire > 0.3 ? Math.ceil((it.fire + it.burnt) * rows) : 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      windowPos(it, c, r, P);
      if (P.y + 0.7 > top - 0.2) continue;
      const bit = r * cols + c <= 30 ? 1 << (r * cols + c) : 0;
      const broken = (it.broken & bit) !== 0 || it.burnt > 0.55;
      const burning = r < fireRows && hash01(it.seed + r, c) < 0.8;
      // at night many windows are lit (and they flicker with lightning)
      const lit = it.elec > 0.2 ? Math.sin(t * 37 + c * 3 + r * 5) > 0 : g.daylight < 0.4 && hash01(it.seed + r, c + 7) < 0.55;
      ctx.fillStyle = burning ? (Math.sin(t * 9 + c + r) > 0 ? '#ff9a3c' : '#ffcf5a') : lit ? '#fff4a8' : broken ? '#2a2220' : tone('#a9d0e2', it, 0.2);
      ctx.fillRect(P.x - 0.45, P.y - 0.6, 0.9, 1.2);
      ctx.strokeStyle = trim;
      ctx.lineWidth = 0.07;
      ctx.strokeRect(P.x - 0.45, P.y - 0.6, 0.9, 1.2);
      if (broken && !burning && it.burnt < 0.55) {
        ctx.fillStyle = 'rgba(215,240,250,0.75)';
        ctx.beginPath();
        ctx.moveTo(P.x - 0.45, P.y + 0.6);
        ctx.lineTo(P.x - 0.15, P.y + 0.1);
        ctx.lineTo(P.x + 0.05, P.y + 0.6);
        ctx.closePath();
        ctx.fill();
      }
      if (it.frost > 0.4) {
        ctx.fillStyle = 'rgba(250,253,255,0.9)';
        ctx.fillRect(P.x - 0.5, P.y - 0.7, 1, 0.1);
      }
    }
  }
  // ground floor: a door + shop window and sign, or a plain door
  const dx = it.room >= 0 ? it.doorX : it.x;
  const gy = g.terrain.groundAt(dx);
  ctx.fillStyle = it.burnt > 0.6 ? '#1d1714' : tone(it.room >= 0 ? '#6b4a2e' : '#7d6a58', it, 0.15);
  ctx.fillRect(dx - 0.65, gy - 0.1, 1.3, 2.25);
  ctx.strokeStyle = doorLit ? '#ffe066' : trim;
  ctx.lineWidth = doorLit ? 0.14 : 0.08;
  ctx.strokeRect(dx - 0.65, gy - 0.1, 1.3, 2.25);
  ctx.fillStyle = '#e8c35a';
  ctx.beginPath();
  ctx.arc(dx + 0.4, gy + 1, 0.07, 0, Math.PI * 2);
  ctx.fill();
  if (it.room < 0 && def.sign) {
    // the workers' buildings: a sign; the fire station has its big red garage doors
    if (it.bid === 'firestation') {
      for (const s2 of [-1, 1]) {
        const gx = it.x + s2 * Math.min(2.2, it.w * 0.22);
        ctx.fillStyle = it.burnt > 0.6 ? '#1d1714' : tone('#c62828', it, 0.12);
        ctx.fillRect(gx - 1.4, gy - 0.1, 2.8, 3.2);
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        for (let y = gy + 0.3; y < gy + 3; y += 0.4) {
          ctx.moveTo(gx - 1.35, y);
          ctx.lineTo(gx + 1.35, y);
        }
        ctx.stroke();
        ctx.fillStyle = 'rgba(190,230,245,0.8)';
        ctx.fillRect(gx - 1.1, gy + 2.2, 2.2, 0.5);
      }
    }
    ctx.fillStyle = it.burnt > 0.5 ? '#2b2420' : tone(def.signColor, it, 0.1);
    const sw = Math.min(it.w - 0.6, 0.42 * def.sign.length + 0.8);
    const sy = it.bid === 'firestation' ? gy + 3.4 : gy + 2.3;
    ctx.fillRect(it.x - sw / 2, sy, sw, 0.62);
    worldText(R, def.sign, it.x, sy + 0.31, 0.42, it.burnt > 0.5 ? '#6b5a50' : '#fffaf0');
    R.xfWorld();
  }
  // the builder's scaffolding on the building he is repairing
  if (g.workers.target === it) {
    ctx.strokeStyle = '#8b5e34';
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    for (let x = x0 + 0.3; x <= x1 - 0.2; x += 1.6) {
      ctx.moveTo(x, it.base);
      ctx.lineTo(x, Math.min(top, it.base + 7));
    }
    for (let y = it.base + 1.5; y < Math.min(top, it.base + 7); y += 1.6) {
      ctx.moveTo(x0 + 0.2, y);
      ctx.lineTo(x1 - 0.2, y);
    }
    ctx.stroke();
  }
  if (it.room >= 0) {
    // shop windows either side of the door
    for (const s of [-1, 1]) {
      const wx = dx + s * 1.8;
      if (wx < x0 + 0.6 || wx > x1 - 0.6) continue;
      ctx.fillStyle = it.damage > 0.45 || it.burnt > 0.55 ? '#2a2220' : tone('#b9dcea', it, 0.15);
      ctx.fillRect(wx - 0.8, gy + 0.6, 1.6, 1.4);
      ctx.strokeStyle = trim;
      ctx.lineWidth = 0.07;
      ctx.strokeRect(wx - 0.8, gy + 0.6, 1.6, 1.4);
    }
    if (def.sign) {
      ctx.fillStyle = it.burnt > 0.5 ? '#2b2420' : tone(def.signColor, it, 0.1);
      const sw = Math.min(it.w - 0.6, 0.42 * def.sign.length + 0.8);
      ctx.fillRect(dx - sw / 2, gy + 2.3, sw, 0.62);
      worldText(R, def.sign, dx, gy + 2.61, 0.42, it.burnt > 0.5 ? '#6b5a50' : '#fffaf0');
      R.xfWorld();
    }
  }
  wallDetails(R, it, x0, x1, it.base, top);
  if (it.fire > 0.3) {
    for (let k = 0; k < 3; k++) {
      windowPos(it, k % cols, Math.min(rows - 1, Math.floor(hash01(it.seed, k) * Math.max(1, fireRows))), P);
      if (P.y < top) R.flame(P.x, P.y + 0.4, 0.4 + it.fire * 0.3, 0.9 + it.fire * 1.3 * (0.7 + 0.3 * Math.sin(t * 7 + k)), it.seed + k);
    }
  }
}

/** Rot crusts, fruiting fungi, acid streaks and holes, cracks, icicles. */
function wallDetails(R: Renderer, it: BackItem, x0: number, x1: number, base: number, top: number): void {
  const ctx = R.ctx;
  const w = x1 - x0, hgt = top - base;
  if (it.rot > 0.12) {
    // dry rot creeping up the facade (mycelium first, then the weeping fruiting bodies)
    const n = Math.round(it.rot * 8);
    for (let k = 0; k < n; k++) {
      const px = x0 + hash01(it.seed, k + 30) * w, py = base + hash01(it.seed, k + 31) * hgt * Math.min(1, it.rot * 1.1);
      const r = 0.3 + hash01(it.seed, k + 32) * 0.5 * it.rot;
      drawMerule(ctx, px, py, r, it.seed + k * 7, Math.min(1, it.rot * 1.3 - k * 0.04));
    }
  }
  if (it.shroom > 0.15) {
    const sd = strainDef(it.strain);
    const n = Math.round(it.shroom * 7);
    for (let k = 0; k < n; k++) {
      const px = x0 + (0.1 + 0.8 * hash01(it.seed, k + 50)) * w, py = k % 2 ? base + 0.05 : base + 2.9 + hash01(it.seed, k + 51) * 2.4 * Math.floor(hash01(it.seed, k + 52) * 3);
      drawMiniShroom(ctx, it.strain, px, py, 0.18 + 0.1 * it.shroom, sd.cap, sd.capDark, sd.stem);
    }
  }
  if (it.etched > 0.08) {
    ctx.strokeStyle = 'rgba(140,200,70,0.7)';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    const n = Math.round(it.etched * 8);
    for (let k = 0; k < n; k++) {
      const px = x0 + hash01(it.seed, k + 70) * w;
      ctx.moveTo(px, base + Math.min(hgt, 3.5));
      ctx.lineTo(px + 0.06, base);
    }
    ctx.stroke();
    if (it.etched > 0.5) {
      ctx.fillStyle = '#3a3330';
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.ellipse(x0 + w * (0.2 + k * 0.6), base + 0.3, 0.35 * it.etched, 0.25 * it.etched, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (it.damage > 0.2) {
    ctx.strokeStyle = 'rgba(50,38,30,0.75)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    const n = Math.round(it.damage * 6);
    for (let k = 0; k < n; k++) {
      let px = x0 + hash01(it.seed, k) * w, py = base + 1 + hash01(it.seed, k + 9) * hgt * 0.7;
      ctx.moveTo(px, py);
      for (let j = 0; j < 4; j++) {
        px += (hash01(it.seed, k * 7 + j) - 0.5) * 0.7;
        py -= 0.35;
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    if (it.damage > 0.7) {
      // blown-through holes
      ctx.fillStyle = '#2a2220';
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.ellipse(x0 + w * (0.25 + 0.5 * hash01(it.seed, k + 140)), base + 3 + hgt * 0.4 * hash01(it.seed, k + 141), 0.9, 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (it.frost > 0.35) {
    ctx.fillStyle = 'rgba(240,250,255,0.9)';
    const n = Math.round(it.frost * 10);
    for (let k = 0; k < n; k++) {
      const px = x0 + (k + 0.5) * (w / n);
      ctx.beginPath();
      ctx.moveTo(px - 0.07, top);
      ctx.lineTo(px + 0.07, top);
      ctx.lineTo(px, top - 0.25 - 0.4 * hash01(it.seed, k + 90) * it.frost);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawTree(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  const fall = it.ruin * (Math.PI / 2) * 0.92 * -it.fallDir;
  const pine = it.variant % 3 === 2; // some are conifers
  ctx.save();
  ctx.translate(it.x, it.base);
  ctx.rotate(fall);
  const trunkH = it.h * (pine ? 0.3 : 0.5), tw = 0.18 + it.w * 0.045;
  const bark = tone('#6e4f38', it, 0.12), barkDark = tone('#4a3626', it, 0.1);
  // the trunk: flared roots, a slight lean, bark lines
  ctx.fillStyle = bark;
  ctx.strokeStyle = barkDark;
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(-tw * 1.9, -0.35);
  ctx.quadraticCurveTo(-tw * 0.9, -0.2, -tw, 0.3);
  ctx.lineTo(-tw * 0.55, trunkH + 0.3);
  ctx.lineTo(tw * 0.55, trunkH + 0.3);
  ctx.lineTo(tw, 0.3);
  ctx.quadraticCurveTo(tw * 0.9, -0.2, tw * 1.9, -0.35);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const bx = (hash01(it.seed, k + 200) - 0.5) * tw * 1.2;
    ctx.moveTo(bx, 0.1 + hash01(it.seed, k + 201) * 0.4);
    ctx.lineTo(bx * 0.8, 0.5 + hash01(it.seed, k + 202) * trunkH * 0.8);
  }
  ctx.stroke();
  const cover = it.cover * (1 - it.burnt * 0.9);
  const sway = Math.sin(t * 0.8 + it.seed) * 0.06;
  // branches (bare when the leaves are gone)
  if (!pine) {
    ctx.strokeStyle = bark;
    ctx.lineCap = 'round';
    for (let k = 0; k < 5; k++) {
      const side = k % 2 ? 1 : -1, y0 = trunkH * (0.55 + 0.1 * k);
      const len = it.w * (0.25 + hash01(it.seed, k + 210) * 0.2);
      ctx.lineWidth = 0.1 - k * 0.012;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.quadraticCurveTo(side * len * 0.5, y0 + len * 0.3, side * len + sway, y0 + len * 0.75);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
  let cy = trunkH + it.h * 0.22, r = it.w * 0.3;
  if (cover > 0.05) {
    const leaf = tone(pine ? '#3f7d4f' : LEAF[it.variant]!, it, 0.12);
    const dark = shadeHex(leaf, -0.28), light = shadeHex(leaf, 0.22);
    ctx.globalAlpha = Math.min(1, 0.4 + cover);
    if (pine) {
      // tiers of a fir tree
      const h = it.h - trunkH, n = 4;
      for (let k = 0; k < n; k++) {
        const y0 = trunkH + (k * h) / (n + 0.6), w = it.w * 0.55 * (1 - k / (n + 0.5)) * (0.6 + 0.4 * cover);
        const s2 = sway * (k + 1) * 0.5;
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(-w + s2, y0);
        ctx.lineTo(w + s2, y0);
        ctx.lineTo(s2 * 1.4, y0 + h * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = leaf;
        ctx.beginPath();
        ctx.moveTo(-w * 0.75 + s2, y0 + 0.12);
        ctx.lineTo(w * 0.35 + s2, y0 + 0.12);
        ctx.lineTo(s2 * 1.4, y0 + h * 0.4);
        ctx.closePath();
        ctx.fill();
      }
      cy = trunkH + h * 0.4;
      r = it.w * 0.4;
    } else {
      // a canopy of leafy clumps: dark underneath, lit on top
      r = it.w * 0.3 * (0.55 + 0.45 * cover) * (1 + it.lush * 0.2);
      const n = 11;
      ctx.fillStyle = dark;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const cr = r * (0.45 + hash01(it.seed, k + 220) * 0.25);
        const px = Math.cos(a) * r * 0.85 + sway, py = cy + r * 0.35 + Math.sin(a) * r * 0.65;
        ctx.moveTo(px + cr, py);
        ctx.arc(px, py, cr, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = leaf;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const cr = r * (0.38 + hash01(it.seed, k + 230) * 0.22);
        const px = Math.cos(a) * r * 0.7 + sway * 1.2, py = cy + r * 0.5 + Math.sin(a) * r * 0.55;
        ctx.moveTo(px + cr, py);
        ctx.arc(px, py, cr, 0, Math.PI * 2);
      }
      ctx.moveTo(sway + r * 0.7, cy + r * 0.55);
      ctx.arc(sway, cy + r * 0.55, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
      // sunlit tops
      ctx.fillStyle = light;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const px = (hash01(it.seed, k + 240) - 0.5) * r * 1.4 + sway * 1.4, py = cy + r * (0.8 + hash01(it.seed, k + 241) * 0.45);
        const cr = r * (0.14 + hash01(it.seed, k + 242) * 0.12);
        ctx.moveTo(px + cr, py);
        ctx.arc(px, py, cr, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (it.lush > 0.3 && it.burnt < 0.2) {
      ctx.fillStyle = '#ffd1e8';
      for (let k = 0; k < Math.round(it.lush * 10); k++) {
        ctx.beginPath();
        ctx.arc(sway + (hash01(it.seed, k + 110) - 0.5) * r * 2.2, cy + (hash01(it.seed, k + 111) - 0.2) * r * 1.4 + r * 0.4, 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (it.frost > 0.3) {
      ctx.fillStyle = `rgba(250,253,255,${0.6 * it.frost})`;
      ctx.beginPath();
      ctx.arc(sway, cy + r * 1.1, r * 0.9, Math.PI * 0.1, Math.PI * 0.9);
      ctx.fill();
    }
  }
  if (it.shroom > 0.15 || it.rot > 0.2) {
    const sd = strainDef(it.strain);
    const n = Math.max(1, Math.round(Math.max(it.shroom, it.rot) * 4));
    ctx.fillStyle = sd.cap;
    for (let k = 0; k < n; k++) {
      const py = 0.2 + (k * (trunkH * 0.6)) / n, side = k % 2 ? 1 : -1;
      ctx.beginPath();
      ctx.ellipse(side * tw * 0.8, py, 0.22, 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (it.shroom > 0.4) drawMiniShroom(ctx, it.strain, tw + 0.2, -0.35, 0.16, sd.cap, sd.capDark, sd.stem);
  }
  ctx.restore();
  if (it.fire > 0.3) {
    const fx = it.x + Math.sin(fall) * -it.h * 0.6, fy = it.base + Math.cos(fall) * it.h * 0.6;
    for (let k = 0; k < 2; k++) R.flame(fx + (k - 0.5) * it.w * 0.3, fy, 0.3 + it.fire * 0.3, 0.7 + it.fire * (0.9 + 0.3 * Math.sin(t * 8 + k)), it.seed + k);
  }
}

/** A hex colour made lighter (k > 0) or darker (k < 0). */
function shadeHex(c: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  if (!m) return c;
  const n = parseInt(m[1]!, 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

function drawBench(R: Renderer, it: BackItem): void {
  const ctx = R.ctx;
  const wood = tone('#9a6a3a', it, 0.1), iron = tone('#3b3f45', it, 0.1);
  const b = it.base, x0 = it.x - it.w / 2;
  ctx.save();
  if (it.ruined) {
    // broken in the middle
    ctx.translate(it.x, b);
    ctx.rotate(it.fallDir * 0.25 * it.ruin);
    ctx.translate(-it.x, -b);
  }
  ctx.fillStyle = iron;
  ctx.fillRect(x0 + 0.15, b - 0.1, 0.08, 0.55);
  ctx.fillRect(x0 + it.w - 0.23, b - 0.1, 0.08, 0.55);
  ctx.fillStyle = wood;
  ctx.fillRect(x0, b + 0.42, it.w, 0.1);
  ctx.fillRect(x0, b + 0.6, it.w, 0.09);
  ctx.fillRect(x0, b + 0.75, it.w, 0.09);
  ctx.restore();
  if (it.fire > 0.3) R.flame(it.x, b + 0.5, 0.35, 0.6 + it.fire * 0.6, it.seed);
}

function drawLamp(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  const iron = tone('#3b3f45', it, 0.1);
  const bend = it.ruined ? it.ruin * 0.6 * it.fallDir : 0;
  ctx.save();
  ctx.translate(it.x, it.base);
  ctx.rotate(-bend);
  ctx.fillStyle = iron;
  ctx.fillRect(-0.07, -0.2, 0.14, it.h);
  ctx.fillRect(-0.2, -0.2, 0.4, 0.2);
  // the lantern
  const on = it.cover > 0 && (it.elec > 0.2 ? Math.sin(t * 40) > -0.2 : false);
  ctx.fillStyle = it.cover <= 0 ? '#2a2420' : on ? '#fff6b0' : tone('#f2e6b8', it, 0.1);
  ctx.fillRect(-0.2, it.h - 0.15, 0.4, 0.45);
  ctx.strokeStyle = iron;
  ctx.lineWidth = 0.05;
  ctx.strokeRect(-0.2, it.h - 0.15, 0.4, 0.45);
  if (on) {
    ctx.fillStyle = 'rgba(255,246,176,0.35)';
    ctx.beginPath();
    ctx.arc(0, it.h + 0.1, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFountain(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  const b = it.base, x0 = it.x - it.w / 2;
  const stone = tone('#bdb5a6', it, 0.1);
  const water = it.frost > 0.4 ? '#e4f6ff' : it.acid > 0.2 ? '#9fe05a' : '#5aa9f0';
  const broken = it.damage > 0.6;
  // spout and jet
  ctx.fillStyle = stone;
  ctx.fillRect(it.x - 0.15, b + 0.6, 0.3, 1.1);
  ctx.beginPath();
  ctx.ellipse(it.x, b + 1.7, 0.45, 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  if (!broken) {
    ctx.strokeStyle = water;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      const k = it.frost > 0.4 ? 0 : Math.sin(t * 6) * 0.04;
      ctx.moveTo(it.x, b + 1.75);
      ctx.quadraticCurveTo(it.x + s * 0.5, b + 2.35 + k, it.x + s * 0.9, b + 0.8);
    }
    ctx.stroke();
  }
  // basin
  ctx.fillStyle = water;
  ctx.fillRect(x0 + 0.15, b + 0.4, it.w - 0.3, 0.32);
  ctx.fillStyle = stone;
  ctx.beginPath();
  ctx.moveTo(x0, b - 0.2);
  ctx.lineTo(x0 + it.w, b - 0.2);
  ctx.lineTo(x0 + it.w, b + 0.75);
  ctx.lineTo(x0 + it.w - 0.15, b + 0.75);
  ctx.lineTo(x0 + it.w - 0.15, b + 0.25);
  ctx.lineTo(x0 + 0.15, b + 0.25);
  ctx.lineTo(x0 + 0.15, b + 0.75);
  ctx.lineTo(x0, b + 0.75);
  ctx.closePath();
  ctx.fill();
  if (broken) {
    ctx.strokeStyle = '#4a4038';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(it.x - 0.3, b + 0.7);
    ctx.lineTo(it.x - 0.1, b + 0.2);
    ctx.lineTo(it.x + 0.15, b - 0.1);
    ctx.stroke();
  }
}

function drawIceCart(R: Renderer, it: BackItem): void {
  const ctx = R.ctx;
  const b = it.base, x0 = it.x - it.w / 2;
  ctx.fillStyle = tone('#f2f2f2', it, 0.1);
  ctx.fillRect(x0 + 0.1, b + 0.45, it.w - 0.2, 0.9);
  ctx.fillStyle = tone('#7fd8ff', it, 0.1);
  ctx.fillRect(x0 + 0.1, b + 0.8, it.w - 0.2, 0.2);
  // wheels
  ctx.fillStyle = '#3b3f45';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(it.x + s * (it.w / 2 - 0.45), b + 0.28, 0.28, 0, Math.PI * 2);
    ctx.fill();
  }
  // umbrella
  ctx.fillStyle = '#8b8b8b';
  ctx.fillRect(it.x - 0.03, b + 1.35, 0.06, 0.8);
  ctx.fillStyle = tone(it.burnt > 0.3 ? '#3b3330' : '#ff7aa8', it, 0.1);
  ctx.beginPath();
  ctx.moveTo(it.x - 1.1, b + 2.1);
  ctx.quadraticCurveTo(it.x, b + 2.75, it.x + 1.1, b + 2.1);
  ctx.closePath();
  ctx.fill();
  // cones on top
  for (let k = 0; k < 3; k++) {
    const cx = it.x - 0.5 + k * 0.5;
    ctx.fillStyle = '#d9a35a';
    ctx.beginPath();
    ctx.moveTo(cx - 0.12, b + 1.35);
    ctx.lineTo(cx + 0.12, b + 1.35);
    ctx.lineTo(cx, b + 1.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = it.fire > 0.2 ? '#f6e6cf' : ['#ffd1e8', '#fff4c2', '#c9f2d0'][k]!;
    ctx.beginPath();
    ctx.arc(cx, b + 1.42, 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
  if (it.fire > 0.3) R.flame(it.x, b + 1, 0.4, 0.8 + it.fire, it.seed);
}

function drawHayCart(R: Renderer, it: BackItem): void {
  const ctx = R.ctx;
  const b = it.base, x0 = it.x - it.w / 2;
  const sag = it.ruined ? it.ruin * 0.4 : 0;
  ctx.fillStyle = tone('#8b5e34', it, 0.1);
  ctx.fillRect(x0, b + 0.5 - sag, it.w, 0.18);
  ctx.fillStyle = '#4a3626';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(it.x + s * (it.w / 2 - 0.4), b + 0.35 - sag * (s > 0 ? 1 : 0), 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  if (it.burnt < 0.7) {
    ctx.fillStyle = tone('#e3c24d', it, 0.1);
    ctx.beginPath();
    ctx.ellipse(it.x, b + 0.75 - sag, it.w * 0.45, (it.h - 0.7) * (1 - it.burnt * 0.8), 0, 0, Math.PI);
    ctx.fill();
  }
  if (it.fire > 0.3) R.flame(it.x, b + 0.9, 0.5, 0.9 + it.fire * 1.2, it.seed);
}

function drawHaystack(R: Renderer, it: BackItem): void {
  const ctx = R.ctx;
  const b = it.base;
  if (it.burnt > 0.85) {
    ctx.fillStyle = tone('#3b3330', it, 0.1);
    ctx.beginPath();
    ctx.ellipse(it.x, b, it.w * 0.45, 0.3, 0, Math.PI, 0, true);
    ctx.fill();
  } else {
    const h = it.h * (1 - it.burnt * 0.6) * (it.ruined ? 0.5 : 1);
    ctx.fillStyle = tone('#e3c24d', it, 0.1);
    ctx.beginPath();
    ctx.moveTo(it.x - it.w / 2, b - 0.1);
    ctx.quadraticCurveTo(it.x - it.w * 0.45, b + h * 0.9, it.x, b + h);
    ctx.quadraticCurveTo(it.x + it.w * 0.45, b + h * 0.9, it.x + it.w / 2, b - 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = tone('#b8962e', it, 0.1);
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    for (let k = 1; k < 4; k++) {
      ctx.moveTo(it.x - it.w * 0.4 + k * 0.1, b + (h * k) / 4);
      ctx.lineTo(it.x + it.w * 0.4 - k * 0.1, b + (h * k) / 4);
    }
    ctx.stroke();
  }
  if (it.fire > 0.3) R.flame(it.x, b + 0.4, 0.6, 1 + it.fire * 1.4, it.seed);
}

function drawScarecrow(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  const b = it.base;
  ctx.save();
  ctx.translate(it.x, b);
  ctx.rotate(it.ruined ? it.fallDir * 1.2 * it.ruin : Math.sin(t * 0.9 + it.seed) * 0.03);
  ctx.fillStyle = tone('#7d5b43', it, 0.1);
  ctx.fillRect(-0.05, -0.2, 0.1, it.h);
  ctx.fillRect(-0.6, it.h * 0.62, 1.2, 0.08);
  if (it.burnt < 0.7) {
    ctx.fillStyle = tone('#6b8ac9', it, 0.1); // the old shirt
    ctx.fillRect(-0.32, it.h * 0.35, 0.64, 0.45);
    ctx.fillStyle = tone('#e8d29a', it, 0.1); // the sack head
    ctx.beginPath();
    ctx.arc(0, it.h * 0.95, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tone('#5a4a3a', it, 0.1); // the hat
    ctx.fillRect(-0.3, it.h * 1.08, 0.6, 0.06);
    ctx.fillRect(-0.16, it.h * 1.1, 0.32, 0.18);
  }
  ctx.restore();
  if (it.fire > 0.3) R.flame(it.x, b + it.h * 0.5, 0.3, 0.6 + it.fire, it.seed);
}

function drawFence(R: Renderer, it: BackItem): void {
  const ctx = R.ctx;
  const b = it.base, x0 = it.x - it.w / 2;
  ctx.fillStyle = tone('#9a7048', it, 0.1);
  const n = 4;
  for (let k = 0; k < n; k++) {
    const px = x0 + (k * it.w) / (n - 1);
    const lean = it.ruined ? (k % 2 ? 0.25 : -0.2) * it.ruin : 0;
    ctx.save();
    ctx.translate(px, b);
    ctx.rotate(lean);
    ctx.fillRect(-0.06, -0.15, 0.12, it.h);
    ctx.restore();
  }
  if (!it.ruined || it.ruin < 0.5) {
    ctx.fillRect(x0 - 0.1, b + it.h * 0.35, it.w + 0.2, 0.09);
    ctx.fillRect(x0 - 0.1, b + it.h * 0.75, it.w + 0.2, 0.09);
  }
  if (it.fire > 0.3) R.flame(it.x, b + 0.3, 0.4, 0.6 + it.fire, it.seed);
}

/**
 * The windows of a building that are lit at night (the same choice as when they are drawn):
 * the night veil gets a soft hole of light at each of them.
 */
export function litWindows(g: Game, it: BackItem, t: number, out: (x: number, y: number) => void): void {
  if (it.layer !== 'far' || it.kind !== 'building') return;
  const def = BUILDINGS[it.bid ?? 'townhouse'];
  if (def.roof === 'rock' || def.roof === 'crane' || def.roof === 'dome' || it.burnt > 0.55) return;
  const gut = Math.max(it.burnt, Math.min(1, it.damage) * 0.7);
  const top = it.base + it.h * (1 - (1 - SHELL_MIN) * gut) * (1 - it.rot * 0.05);
  const { cols, rows } = windowGrid(it);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      windowPos(it, c, r, P);
      if (P.y + 0.7 > top - 0.2) continue;
      const bit = r * cols + c <= 30 ? 1 << (r * cols + c) : 0;
      if ((it.broken & bit) !== 0) continue;
      const lit = it.elec > 0.2 ? Math.sin(t * 37 + c * 3 + r * 5) > 0 : g.daylight < 0.4 && hash01(it.seed + r, c + 7) < 0.55;
      if (lit) out(P.x, P.y);
    }
  }
}
