/** World extras: rhizomorph links, glowing embers, gas clouds, bullets, laser, sword arc; and the wanted stars. */
import { RES } from '../entities/terrain';
import { strainDef } from '../data/fungi';
import { hash01 } from '../core/rng';
import type { Game } from '../game';
import type { Renderer } from './renderer';

export function drawWorldExtras(R: Renderer, g: Game, layer: 'back' | 'front' | 'hud'): void {
  if (layer === 'back') back(R, g);
  else if (layer === 'front') front(R, g);
  else hud(R, g);
}

function back(R: Renderer, g: Game): void {
  const ctx = R.ctx, t = R.time;
  // embers glowing in burnt grass (dynamic, so not baked into the tiles)
  const gr = g.ground, cam = R.cam;
  const i0 = gr.cell(cam.x - cam.halfW - 1), i1 = gr.cell(cam.x + cam.halfW + 1);
  for (let i = i0; i <= i1; i++) {
    const e = gr.ember[i]!;
    if (e < 0.08) continue;
    const x = (i + 0.5) * RES, y = g.terrain.groundAt(x);
    ctx.fillStyle = `rgba(255,${110 + Math.round(60 * Math.sin(t * 5 + i))},40,${Math.min(0.85, e)})`;
    ctx.fillRect(x - RES / 2, y - 0.05, RES, 0.07 + e * 0.05);
    if (e > 0.4) R.flame(x + (hash01(i, Math.floor(t * 3)) - 0.5) * 0.3, y - 0.02, 0.08 + e * 0.06, 0.15 + e * 0.35 * (0.8 + 0.2 * Math.sin(t * 13 + i)), i);
  }
  // armillaire rhizomorphs: dark bootlace threads with faint foxfire glow
  const links = g.fungi.links;
  if (links.length > 0) {
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass === 0 ? 'rgba(170,255,140,0.22)' : '#3a2616';
      ctx.lineWidth = pass === 0 ? 0.1 : 0.035;
      ctx.beginPath();
      for (const l of links) {
        if (!l.alive) continue;
        const ax = l.a.x, ay = l.a.y;
        const bx = l.b ? l.b.x : l.gx, by = l.b ? l.b.y : l.gy;
        const mx = (ax + bx) / 2 + Math.sin(t * 1.3 + ax) * 0.08, my = (ay + by) / 2 - 0.15;
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(mx, my, bx, by);
      }
      ctx.stroke();
    }
  }
}

function front(R: Renderer, g: Game): void {
  const ctx = R.ctx, t = R.time;
  // gas clouds
  for (const s of g.gases.list) {
    if (!s.active) continue;
    const a = Math.min(1, s.life / 1.2) * Math.min(1, (s.max - s.life) / 0.3 + 0.3);
    if (s.kind === 'h2') {
      ctx.globalAlpha = 0.22 * a;
      ctx.fillStyle = '#d9f2ff';
      ctx.strokeStyle = 'rgba(160,210,240,0.8)';
      ctx.lineWidth = 0.02;
      for (let i = 0; i < 4; i++) {
        const ang = t * 0.8 + i * 1.6 + s.seed;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(ang) * s.r * 0.4, s.y + Math.sin(ang) * s.r * 0.3, s.r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const sd = strainDef(s.strain);
      ctx.fillStyle = sd.capDark;
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2 + t * 0.25 * (i % 2 ? 1 : -1) + s.seed;
        const rr = s.r * (0.3 + 0.4 * hash01(s.seed, i));
        ctx.globalAlpha = (0.14 + 0.1 * hash01(s.seed, i + 7)) * a;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(ang) * rr, s.y + Math.sin(ang) * rr * 0.6, s.r * (0.35 + 0.2 * hash01(s.seed, i + 3)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  const w = g.weapons;
  // tracers
  for (const tr of w.tracers) {
    const a = Math.min(1, tr.life / 0.05);
    ctx.globalAlpha = a;
    ctx.strokeStyle = tr.kind === 2 ? '#9fe8ff' : tr.kind === 1 ? '#ffd0a0' : '#fff6c2';
    ctx.lineWidth = tr.kind === 2 ? 0.05 : 0.035;
    ctx.beginPath();
    if (tr.kind === 2) {
      // taser wire: zigzag
      const n = 8;
      ctx.moveTo(tr.x0, tr.y0);
      for (let i = 1; i <= n; i++) {
        const u = i / n;
        ctx.lineTo(tr.x0 + (tr.x1 - tr.x0) * u + (i < n ? (hash01(i, R.frame) - 0.5) * 0.25 : 0), tr.y0 + (tr.y1 - tr.y0) * u + (i < n ? (hash01(i + 9, R.frame) - 0.5) * 0.25 : 0));
      }
    } else {
      ctx.moveTo(tr.x0, tr.y0);
      ctx.lineTo(tr.x1, tr.y1);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // laser beam (with its bounces)
  if (w.beamN >= 2) {
    for (let pass = 0; pass < 3; pass++) {
      ctx.strokeStyle = pass === 0 ? 'rgba(255,60,200,0.25)' : pass === 1 ? 'rgba(255,90,217,0.8)' : '#ffffff';
      ctx.lineWidth = pass === 0 ? 0.28 + 0.05 * Math.sin(t * 40) : pass === 1 ? 0.1 : 0.035;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w.beam[0]!, w.beam[1]!);
      for (let i = 1; i < w.beamN; i++) ctx.lineTo(w.beam[i * 2]!, w.beam[i * 2 + 1]!);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    const ex = w.beam[(w.beamN - 1) * 2]!, ey = w.beam[(w.beamN - 1) * 2 + 1]!;
    ctx.fillStyle = 'rgba(255,200,240,0.8)';
    ctx.beginPath();
    ctx.arc(ex, ey, 0.12 + 0.04 * Math.sin(t * 50), 0, Math.PI * 2);
    ctx.fill();
  }
  // sword arc
  const sa = g.slashAnim;
  if (sa.t < 0.16) {
    const p = g.player;
    const cx = p.x + p.facing * 0.1, cy = p.y + 0.45;
    const base = Math.atan2(sa.dy, sa.dx);
    const f = p.facing;
    const u = sa.t / 0.16;
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - u)})`;
    ctx.lineWidth = 0.18 * (1 - u) + 0.04;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.55, Math.min(base + f * 1.2, base - f * 1.0), Math.max(base + f * 1.2, base - f * 1.0));
    ctx.stroke();
  }
}

/** Screen space: wanted stars under the top bar (right side), and a "stunned" hint. */
function hud(R: Renderer, g: Game): void {
  const ctx = R.ctx, cam = R.cam;
  const stars = g.wanted.stars;
  const flash = g.wanted.flashT < 1.2 && Math.floor(g.wanted.flashT * 8) % 2 === 0;
  const size = 13, gap = 4;
  const x0 = cam.w - 16 - 5 * (size * 2 + gap), y = 84;
  // on the same dark glass as the rest of the HUD
  if (stars > 0) R.glass(x0 - 6, 66, 5 * (size * 2 + gap) + 14, 50, 12);
  for (let i = 0; i < 5; i++) {
    const on = i < stars;
    if (!on && stars === 0) continue;
    star(ctx, x0 + i * (size * 2 + gap) + size, y, size, on ? (flash ? '#ffffff' : '#ffd166') : 'rgba(255,255,255,0.25)');
  }
  if (stars > 0) {
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffaf0';
    const label = stars >= 5 ? 'SWAT-LEVEL TROUBLE' : stars >= 3 ? 'TASERS OUT' : stars >= 2 ? 'ARMED POLICE' : 'POLICE';
    ctx.fillText(label, x0 + (5 * (size * 2 + gap)) / 2, y + size + 8);
  }
  if (g.player.toolLock > 0 && !g.player.dead) {
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#2b2622';
    ctx.fillStyle = '#9fc3ff';
    const sx = cam.toScreenX(g.player.x), sy = cam.toScreenY(g.player.y + 1.6);
    ctx.strokeText('✦ dazed ✦', sx, sy);
    ctx.fillText('✦ dazed ✦', sx, sy);
  }
}

function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    else ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = '#2b2622';
  ctx.lineWidth = 2;
  ctx.stroke();
}
