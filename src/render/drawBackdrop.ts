/**
 * Background houses and trees (entities/backdrop.ts). Drawn behind the ground tiles in world space,
 * in soft, slightly hazy colours so they read as "behind" the play area. Their look follows their
 * state: fire, soot and charring, rot crusts and sagging, fungi fruiting, frost and icicles, damp,
 * acid streaks, blown-out windows, flickering lights, collapse into rubble / a fallen tree.
 */
import { hash01 } from '../core/rng';
import { strainDef } from '../data/fungi';
import { WINDOWS, type BackItem } from '../entities/backdrop';
import type { Game } from '../game';
import type { Renderer } from './renderer';
import { mix } from './colors';
import { drawMiniShroom } from './drawGround';

const HAZE = '#cfe8f2';
const WALLS = ['#e9dcc4', '#e4cfc0', '#d9dfc8'];
const ROOFS = ['#b7614a', '#8d6a55', '#6f7f8f'];
const BARK = '#7d5b43', LEAF = ['#6ea95a', '#5f9e52', '#7ab565'];

/** Tint a base colour by the item's state, then haze it. */
function tone(c: string, it: BackItem, haze = 0.28): string {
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
  const left = cam.x - cam.halfW - 6, right = cam.x + cam.halfW + 6;
  R.xfWorld();
  ctx.lineJoin = 'round';
  for (const it of g.backdrop.items) {
    if (it.x + it.h < left || it.x - it.h > right) continue;
    if (it.kind === 'house') drawHouse(R, it);
    else drawTree(R, it);
  }
}

function drawHouse(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  const sag = it.ruin * 0.65 + it.rot * 0.12; // collapsing / rot sagging
  const wallH = it.h * 0.6 * (1 - sag * 0.7);
  const x0 = it.x - it.w / 2, x1 = it.x + it.w / 2, b = it.base - 0.4;
  const top = it.base + wallH;
  const lean = (it.ruin * 0.25 + it.rot * 0.06) * it.fallDir;
  const out = tone('#6b5a4a', it, 0.3);
  ctx.lineWidth = 0.05;
  ctx.strokeStyle = out;
  // walls (a skewed quad when it leans)
  ctx.fillStyle = tone(WALLS[it.variant]!, it);
  ctx.beginPath();
  ctx.moveTo(x0, b);
  ctx.lineTo(x1, b);
  ctx.lineTo(x1 + lean, top);
  ctx.lineTo(x0 + lean, top);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // roof: tiles go with blasts / fire; it caves in when ruined
  const roofH = it.h * 0.4 * (1 - sag) * (0.35 + 0.65 * Math.max(it.cover, 1 - it.burnt));
  if (roofH > 0.1) {
    ctx.fillStyle = tone(ROOFS[it.variant]!, it);
    ctx.beginPath();
    ctx.moveTo(x0 - 0.3 + lean, top);
    ctx.lineTo(x1 + 0.3 + lean, top);
    ctx.lineTo(it.x + lean * 1.3, top + roofH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (it.cover < 0.9 || it.burnt > 0.4) {
      // holes in the roof: the rafters show
      ctx.strokeStyle = tone('#3b2a20', it, 0.2);
      ctx.lineWidth = 0.06;
      ctx.beginPath();
      for (let k = 1; k < 4; k++) {
        const u = k / 4;
        ctx.moveTo(x0 + (x1 - x0) * u + lean, top);
        ctx.lineTo(it.x + lean * 1.3 + (u - 0.5) * 0.4, top + roofH * 0.9);
      }
      ctx.stroke();
    }
    if (it.frost > 0.25) {
      // snow on the roof
      ctx.strokeStyle = 'rgba(250,253,255,0.95)';
      ctx.lineWidth = 0.12 * it.frost;
      ctx.beginPath();
      ctx.moveTo(x0 - 0.3 + lean, top + 0.03);
      ctx.lineTo(it.x + lean * 1.3, top + roofH);
      ctx.lineTo(x1 + 0.3 + lean, top + 0.03);
      ctx.stroke();
    }
  }
  if (it.ruin < 0.95) {
    // chimney (smoking when all is well)
    const cx = it.x + it.w * 0.22 + lean;
    ctx.fillStyle = tone('#9a6a55', it);
    ctx.fillRect(cx - 0.15, top + roofH * 0.35, 0.3, roofH * 0.55 + 0.2);
    // door
    ctx.fillStyle = tone('#7a5634', it);
    ctx.fillRect(it.x - 0.3 + lean * 0.2, b + 0.4, 0.6, Math.min(1.2, wallH * 0.55));
    // windows: glass, lit (flickers with lightning), or blown out
    for (let k = 0; k < WINDOWS.length; k++) {
      const wx = it.x + WINDOWS[k]![0] * it.w + lean * 0.6, wy = it.base + WINDOWS[k]![1] * wallH;
      const broken = (it.broken & (1 << k)) !== 0 || it.burnt > 0.5;
      const lit = it.elec > 0.2 ? Math.sin(t * 40 + k * 3) > 0 : false;
      ctx.fillStyle = broken ? '#2a2220' : lit ? '#fff4a8' : it.fire > 0.3 ? '#ff9a3c' : tone('#a9d6e8', it, 0.15);
      ctx.fillRect(wx - 0.3, wy - 0.25, 0.6, 0.5);
      ctx.strokeStyle = out;
      ctx.lineWidth = 0.04;
      ctx.strokeRect(wx - 0.3, wy - 0.25, 0.6, 0.5);
      if (broken) {
        ctx.fillStyle = 'rgba(215,240,250,0.8)';
        ctx.beginPath();
        ctx.moveTo(wx - 0.3, wy + 0.25);
        ctx.lineTo(wx - 0.1, wy + 0.05);
        ctx.lineTo(wx + 0.02, wy + 0.25);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  // cracks from blasts
  if (it.damage > 0.2) {
    ctx.strokeStyle = 'rgba(50,38,30,0.75)';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    const n = Math.round(it.damage * 4);
    for (let k = 0; k < n; k++) {
      let px = x0 + hash01(it.seed, k) * it.w, py = it.base + hash01(it.seed, k + 9) * wallH;
      ctx.moveTo(px, py);
      for (let j = 0; j < 3; j++) {
        px += (hash01(it.seed, k * 7 + j) - 0.5) * 0.5;
        py -= 0.25;
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }
  wallDetails(R, it, x0, x1, it.base, top, lean);
  if (it.ruin > 0.3) {
    // the rubble heap it became
    ctx.fillStyle = tone(it.burnt > 0.6 ? '#3b3330' : '#a09080', it, 0.2);
    ctx.beginPath();
    ctx.moveTo(x0 - 0.6, b + 0.4);
    ctx.quadraticCurveTo(it.x, it.base + 0.3 + it.ruin * 1.1, x1 + 0.6, b + 0.4);
    ctx.closePath();
    ctx.fill();
  }
  if (it.fire > 0.3) {
    for (let k = 0; k < 3; k++) R.flame(x0 + it.w * (0.2 + k * 0.3) + lean, top + roofH * 0.3 * (1 - it.ruin), 0.35 + it.fire * 0.3, 0.8 + it.fire * 1.2 * (0.7 + 0.3 * Math.sin(t * 7 + k)), it.seed + k);
  }
}

/** Rot crusts, fruiting fungi, acid streaks, icicles, damp marks on a wall. */
function wallDetails(R: Renderer, it: BackItem, x0: number, x1: number, base: number, top: number, lean: number): void {
  const ctx = R.ctx;
  const w = x1 - x0, hgt = top - base;
  if (it.rot > 0.12) {
    // dry rot: brown crust patches with a pale growing rim, spreading up from the foot
    const n = Math.round(it.rot * 7);
    for (let k = 0; k < n; k++) {
      const px = x0 + hash01(it.seed, k + 30) * w + lean * 0.3, py = base + hash01(it.seed, k + 31) * hgt * Math.min(1, it.rot * 1.3);
      const r = 0.18 + hash01(it.seed, k + 32) * 0.3 * it.rot;
      ctx.fillStyle = 'rgba(255,240,215,0.75)';
      ctx.beginPath();
      ctx.arc(px, py, r * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9a5a26';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (it.shroom > 0.15) {
    const sd = strainDef(it.strain);
    const n = Math.round(it.shroom * 6);
    for (let k = 0; k < n; k++) {
      const px = x0 + (0.1 + 0.8 * hash01(it.seed, k + 50)) * w, py = k % 2 ? base + 0.05 : base + hash01(it.seed, k + 51) * hgt * 0.8;
      drawMiniShroom(ctx, it.strain, px, py, 0.14 + 0.08 * it.shroom, sd.cap, sd.capDark, sd.stem);
    }
  }
  if (it.etched > 0.08) {
    ctx.strokeStyle = 'rgba(140,200,70,0.7)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    const n = Math.round(it.etched * 6);
    for (let k = 0; k < n; k++) {
      const px = x0 + hash01(it.seed, k + 70) * w;
      ctx.moveTo(px, base + hgt * 0.5);
      ctx.lineTo(px + 0.05, base);
    }
    ctx.stroke();
    if (it.etched > 0.5) {
      // eaten through: holes at the foot of the wall
      ctx.fillStyle = '#3a3330';
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.ellipse(x0 + w * (0.25 + k * 0.5), base + 0.25, 0.25 * it.etched, 0.18 * it.etched, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (it.frost > 0.35) {
    ctx.fillStyle = 'rgba(240,250,255,0.9)';
    const n = Math.round(it.frost * 8);
    for (let k = 0; k < n; k++) {
      const px = x0 + (k + 0.5) * (w / n) + lean;
      ctx.beginPath();
      ctx.moveTo(px - 0.06, top);
      ctx.lineTo(px + 0.06, top);
      ctx.lineTo(px, top - 0.2 - 0.3 * hash01(it.seed, k + 90) * it.frost);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawTree(R: Renderer, it: BackItem): void {
  const ctx = R.ctx, t = R.time;
  // a rotten or burnt tree that fell lies along the ground
  const fall = it.ruin * (Math.PI / 2) * 0.92 * -it.fallDir;
  ctx.save();
  ctx.translate(it.x, it.base);
  ctx.rotate(fall);
  const trunkH = it.h * 0.55, tw = 0.22 + it.w * 0.05;
  ctx.fillStyle = tone(BARK, it);
  ctx.strokeStyle = tone('#4a3626', it, 0.25);
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(-tw, -0.4);
  ctx.lineTo(tw, -0.4);
  ctx.lineTo(tw * 0.6, trunkH);
  ctx.lineTo(-tw * 0.6, trunkH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // branches (show when the leaves are gone)
  ctx.strokeStyle = tone(BARK, it);
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(0, trunkH * 0.8);
  ctx.lineTo(-it.w * 0.3, trunkH + it.h * 0.2);
  ctx.moveTo(0, trunkH * 0.9);
  ctx.lineTo(it.w * 0.32, trunkH + it.h * 0.25);
  ctx.moveTo(0, trunkH);
  ctx.lineTo(0.05, it.h * 0.92);
  ctx.stroke();
  // canopy: fuller and blossoming on lush ground; thins with blasts and fire
  const cover = it.cover * (1 - it.burnt * 0.9);
  if (cover > 0.05) {
    const lush = 1 + it.lush * 0.25;
    const r = it.w * 0.32 * (0.5 + 0.5 * cover) * lush;
    const sway = Math.sin(t * 0.8 + it.seed) * 0.05;
    ctx.fillStyle = tone(LEAF[it.variant]!, it);
    ctx.globalAlpha = Math.min(1, 0.4 + cover);
    ctx.beginPath();
    const cy = trunkH + it.h * 0.22;
    ctx.arc(-r * 0.6 + sway, cy, r, 0, Math.PI * 2);
    ctx.arc(r * 0.6 + sway, cy + r * 0.1, r * 0.95, 0, Math.PI * 2);
    ctx.arc(sway, cy + r * 0.7, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (it.lush > 0.3 && it.burnt < 0.2) {
      // blossoms (ash-fed meadow)
      ctx.fillStyle = '#ffd1e8';
      for (let k = 0; k < Math.round(it.lush * 10); k++) {
        ctx.beginPath();
        ctx.arc(sway + (hash01(it.seed, k + 110) - 0.5) * r * 2.2, cy + (hash01(it.seed, k + 111) - 0.2) * r * 1.4, 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (it.frost > 0.3) {
      ctx.fillStyle = `rgba(250,253,255,${0.6 * it.frost})`;
      ctx.beginPath();
      ctx.arc(sway, cy + r * 1.2, r * 0.9, Math.PI * 0.1, Math.PI * 0.9);
      ctx.fill();
    }
  }
  // bracket fungi / mushrooms on the trunk, rot crust
  if (it.shroom > 0.15 || it.rot > 0.2) {
    const sd = strainDef(it.strain);
    const n = Math.max(1, Math.round(Math.max(it.shroom, it.rot) * 4));
    for (let k = 0; k < n; k++) {
      const py = 0.2 + k * (trunkH * 0.6) / n, side = k % 2 ? 1 : -1;
      ctx.fillStyle = sd.cap;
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
