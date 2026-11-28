/**
 * Drawings of the funny objects (in the object's own frame, y up, metres), the ghost of the
 * haunted attic, and the screen-wide weather / disco / alarm overlays.
 */
import { hash01 } from '../core/rng';
import { roomAt, roomX0 } from '../core/world';
import type { Obj } from '../entities/types';
import type { Game } from '../game';
import type { Renderer } from './renderer';

const OUT = '#2b2622';

/** Tags drawn here instead of as a plain shape. */
export const FUNNY_TAGS = new Set<string>(['duck', 'flamingo', 'cone', 'vending', 'jukebox', 'extinguisher', 'pinata', 'cuckoo', 'arcade', 'gator', 'button', 'book', 'redbook', 'golden', 'can', 'gnome', 'gnomeking', 'swordstone']);

function ell(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, a = 0): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, stroke = true): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  if (stroke) ctx.strokeRect(x, y, w, h);
}

/** Draw one funny object (the transform is already the object's). */
export function drawFunny(R: Renderer, o: Obj, s: number, t: number): void {
  const ctx = R.ctx;
  ctx.save();
  ctx.scale(s, s);
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.03;
  ctx.lineJoin = 'round';
  switch (o.tag) {
    case 'duck': {
      ell(ctx, -0.02, -0.06, 0.2, 0.12, '#ffd84a');
      ell(ctx, 0.09, 0.1, 0.1, 0.09, '#ffd84a');
      ctx.fillStyle = '#ff8a3d';
      ctx.beginPath();
      ctx.moveTo(0.17, 0.11);
      ctx.lineTo(0.27, 0.07);
      ctx.lineTo(0.17, 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(0.11, 0.13, 0.018, 0, Math.PI * 2);
      ctx.fill();
      // its wing
      ctx.beginPath();
      ctx.ellipse(-0.05, -0.05, 0.09, 0.05, -0.3, 0, Math.PI);
      ctx.stroke();
      break;
    }
    case 'flamingo': {
      ctx.strokeStyle = '#d0507f';
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(-0.03, -0.25);
      ctx.lineTo(-0.05, -0.55);
      ctx.moveTo(0.04, -0.25);
      ctx.lineTo(0.04, -0.55);
      ctx.stroke();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.03;
      ell(ctx, 0, -0.12, 0.24, 0.15, '#ff8fb8');
      ctx.strokeStyle = '#ff8fb8';
      ctx.lineWidth = 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.15, -0.05);
      ctx.quadraticCurveTo(0.28, 0.25, 0.05, 0.38);
      ctx.stroke();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.03;
      ell(ctx, 0.06, 0.42, 0.08, 0.07, '#ff8fb8');
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.moveTo(0.12, 0.43);
      ctx.lineTo(0.2, 0.36);
      ctx.lineTo(0.12, 0.39);
      ctx.fill();
      // shiny inflatable
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-0.08, -0.06, 0.08, 0.03, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cone': {
      ctx.fillStyle = '#ff7a1a';
      ctx.beginPath();
      ctx.moveTo(-0.24, -0.3);
      ctx.lineTo(0.24, -0.3);
      ctx.lineTo(0.06, 0.3);
      ctx.lineTo(-0.06, 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-0.15, -0.08, 0.3, 0.07);
      ctx.fillRect(-0.1, 0.1, 0.2, 0.06);
      break;
    }
    case 'vending': {
      box(ctx, -0.475, -0.925, 0.95, 1.85, '#c62828');
      box(ctx, -0.38, -0.2, 0.5, 0.95, '#1b2a3a');
      const cols = ['#ffd166', '#4fc3f7', '#8bc34a', '#ff4fa3'];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
        ctx.fillStyle = cols[(r + c) % 4]!;
        ctx.fillRect(-0.33 + c * 0.15, 0.6 - r * 0.22, 0.09, 0.15);
      }
      box(ctx, 0.2, 0.3, 0.18, 0.25, '#e0e0e0');
      box(ctx, -0.33, -0.7, 0.45, 0.15, '#111');
      ctx.fillStyle = '#fff';
      ctx.fillRect(-0.4, 0.78, 0.8, 0.08);
      break;
    }
    case 'jukebox': {
      ctx.fillStyle = '#8b4a1e';
      ctx.beginPath();
      ctx.moveTo(-0.5, -0.75);
      ctx.lineTo(-0.5, 0.3);
      ctx.arc(0, 0.3, 0.5, Math.PI, 0, true);
      ctx.lineTo(0.5, -0.75);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // the light band, chasing colours
      const cols = ['#ff4fa3', '#ffd166', '#4fc3f7', '#8bc34a', '#ff7043'];
      ctx.lineWidth = 0.08;
      for (let k = 0; k < 5; k++) {
        ctx.strokeStyle = cols[(k + Math.floor(t * 6)) % 5]!;
        ctx.beginPath();
        ctx.arc(0, 0.3, 0.42, Math.PI + (k * Math.PI) / 5, Math.PI + ((k + 1) * Math.PI) / 5);
        ctx.stroke();
      }
      ctx.lineWidth = 0.03;
      ctx.strokeStyle = OUT;
      box(ctx, -0.3, -0.25, 0.6, 0.4, '#f2e6c8');
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = '#b05a2a';
        ctx.fillRect(-0.26 + k * 0.14, -0.2, 0.1, 0.3);
      }
      box(ctx, -0.35, -0.7, 0.7, 0.3, '#5a2a10');
      break;
    }
    case 'extinguisher': {
      box(ctx, -0.15, -0.35, 0.3, 0.6, '#d32f2f');
      ctx.beginPath();
      ctx.ellipse(0, 0.25, 0.15, 0.07, 0, Math.PI, 0, true);
      ctx.fillStyle = '#d32f2f';
      ctx.fill();
      ctx.stroke();
      box(ctx, -0.04, 0.3, 0.08, 0.06, '#333');
      ctx.strokeStyle = '#222';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(0.03, 0.34);
      ctx.quadraticCurveTo(0.22, 0.3, 0.2, 0.05);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-0.1, -0.12, 0.2, 0.14);
      break;
    }
    case 'pinata': {
      const cols = ['#ff4fa3', '#ffd166', '#4fc3f7', '#8bc34a', '#ff7043'];
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 0.32, 0, Math.PI * 2);
      ctx.clip();
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = cols[k % 5]!;
        ctx.fillRect(-0.35, -0.35 + k * 0.12, 0.7, 0.12);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(0, 0, 0.32, 0, Math.PI * 2);
      ctx.stroke();
      // star points
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + Math.PI / 2;
        ctx.fillStyle = cols[k]!;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.25) * 0.3, Math.sin(a - 0.25) * 0.3);
        ctx.lineTo(Math.cos(a) * 0.48, Math.sin(a) * 0.48);
        ctx.lineTo(Math.cos(a + 0.25) * 0.3, Math.sin(a + 0.25) * 0.3);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'cuckoo': {
      box(ctx, -0.17, -0.27, 0.34, 0.4, '#7a4a22');
      ctx.fillStyle = '#5a3416';
      ctx.beginPath();
      ctx.moveTo(-0.24, 0.12);
      ctx.lineTo(0, 0.28);
      ctx.lineTo(0.24, 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ell(ctx, 0, -0.06, 0.1, 0.1, '#fffaf0');
      ctx.beginPath();
      ctx.moveTo(0, -0.06);
      ctx.lineTo(0.06 * Math.cos(t), -0.06 + 0.06 * Math.sin(t));
      ctx.stroke();
      const sw = Math.sin(t * 3) * 0.08;
      ctx.beginPath();
      ctx.moveTo(0, -0.27);
      ctx.lineTo(sw, -0.45);
      ctx.stroke();
      ell(ctx, sw, -0.47, 0.035, 0.035, '#e8b923');
      break;
    }
    case 'arcade': {
      box(ctx, -0.45, -0.9, 0.9, 1.8, '#2a1f40');
      ctx.fillStyle = '#ff4fa3';
      ctx.fillRect(-0.45, 0.62, 0.9, 0.2);
      // the screen
      box(ctx, -0.35, 0.05, 0.7, 0.5, '#0b1a0b');
      ctx.fillStyle = '#7CFC00';
      for (let k = 0; k < 7; k++) {
        if (hash01(o.id, k + Math.floor(t * 3)) < 0.5) ctx.fillRect(-0.3 + k * 0.09, 0.15 + hash01(o.id + 1, k) * 0.3, 0.06, 0.06);
      }
      box(ctx, -0.42, -0.15, 0.84, 0.15, '#4a3a6a');
      for (const [x, c] of [[-0.25, '#ff3b30'], [0, '#ffd166'], [0.2, '#4fc3f7']] as const) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x, -0.07, 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'gator': {
      ctx.fillStyle = '#4a7a3a';
      ctx.beginPath();
      ctx.moveTo(-1.2, -0.1);
      ctx.quadraticCurveTo(-0.6, 0.25, 0.2, 0.22);
      ctx.lineTo(1.2, 0.08);
      ctx.lineTo(1.2, -0.12);
      ctx.lineTo(0.3, -0.27);
      ctx.lineTo(-0.9, -0.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // bumps on the back
      ctx.fillStyle = '#3a6a2a';
      for (let k = 0; k < 7; k++) {
        ctx.beginPath();
        ctx.arc(-0.8 + k * 0.17, 0.17 + Math.sin(k) * 0.02, 0.05, 0, Math.PI);
        ctx.fill();
      }
      // the teeth
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const x = 0.62 + k * 0.1;
        ctx.moveTo(x, -0.04);
        ctx.lineTo(x + 0.04, -0.1);
        ctx.lineTo(x + 0.08, -0.04);
      }
      ctx.fill();
      ell(ctx, 0.55, 0.13, 0.06, 0.045, '#ffe066');
      ctx.fillStyle = OUT;
      ctx.fillRect(0.54, 0.09, 0.02, 0.08);
      // legs
      ctx.fillStyle = '#4a7a3a';
      for (const x of [-0.5, 0.25]) ctx.fillRect(x, -0.35, 0.12, 0.12);
      break;
    }
    case 'button': {
      box(ctx, -0.25, -0.15, 0.5, 0.08, '#555');
      ell(ctx, 0, -0.04, 0.16, 0.1, '#e53935');
      ctx.fillStyle = 'rgba(190,232,242,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, -0.02, 0.24, 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
      break;
    }
    case 'book':
    case 'redbook': {
      const red = o.tag === 'redbook';
      const c = red ? '#b71c1c' : ['#3b6ea5', '#7a3a8a', '#2e7d32', '#8a5a2a'][Math.floor(hash01(o.id, 3) * 4)]!;
      box(ctx, -0.09, -0.2, 0.18, 0.4, c);
      ctx.fillStyle = red ? '#ffd166' : 'rgba(255,255,255,0.5)';
      ctx.fillRect(-0.09, 0.1, 0.18, 0.03);
      ctx.fillRect(-0.09, -0.12, 0.18, 0.03);
      break;
    }
    case 'golden': {
      const glow = 0.5 + 0.3 * Math.sin(t * 4);
      ctx.fillStyle = `rgba(255,224,102,${glow * 0.4})`;
      ctx.beginPath();
      ctx.arc(0, 0.05, 0.6, 0, Math.PI * 2);
      ctx.fill();
      box(ctx, -0.07, -0.25, 0.14, 0.28, '#fff3c4');
      ctx.fillStyle = '#e8b923';
      ctx.beginPath();
      ctx.ellipse(0, 0.04, 0.26, 0.2, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffbe0';
      for (const [x, y] of [[-0.1, 0.12], [0.08, 0.16], [0.14, 0.08]] as const) {
        ctx.beginPath();
        ctx.arc(x, y, 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'swordstone': {
      ctx.fillStyle = '#8a9098';
      ctx.beginPath();
      ctx.moveTo(-0.75, -0.47);
      ctx.lineTo(0.75, -0.47);
      ctx.lineTo(0.62, 0.3);
      ctx.quadraticCurveTo(0, 0.55, -0.6, 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(80,120,60,0.6)'; // moss
      ctx.beginPath();
      ctx.ellipse(-0.35, 0.3, 0.3, 0.08, 0.2, 0, Math.PI * 2);
      ctx.fill();
      // the blade sticking out, the guard, the grip, a glint
      box(ctx, -0.04, 0.4, 0.08, 0.55, '#dfe6ee');
      box(ctx, -0.22, 0.93, 0.44, 0.07, '#c9a227');
      box(ctx, -0.035, 1.0, 0.07, 0.26, '#5a3a22');
      ell(ctx, 0, 1.3, 0.06, 0.06, '#c9a227');
      ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.4 * Math.sin(t * 3)})`;
      ctx.beginPath();
      ctx.arc(0.02, 0.75, 0.05, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'can':
      box(ctx, -0.07, -0.12, 0.14, 0.24, hash01(o.id, 1) < 0.5 ? '#e53935' : '#1e88e5');
      ctx.fillStyle = '#e0e0e0';
      ctx.fillRect(-0.07, 0.09, 0.14, 0.03);
      break;
    case 'gnome':
    case 'gnomeking': {
      const k = o.tag === 'gnomeking' ? 1.9 / 0.5 : 1;
      ctx.scale(k * (o.tag === 'gnomeking' ? 1.1 / 0.32 / k : 1), k);
      ctx.lineWidth = 0.03 / k;
      // coat, beard, face, hat
      box(ctx, -0.13, -0.25, 0.26, 0.24, '#2f6db5');
      ctx.fillStyle = '#5a3a22';
      ctx.fillRect(-0.12, -0.25, 0.1, 0.05);
      ctx.fillRect(0.02, -0.25, 0.1, 0.05);
      ell(ctx, 0, 0.02, 0.1, 0.07, '#f0c9a2');
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-0.1, 0.0);
      ctx.quadraticCurveTo(0, -0.22, 0.1, 0.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d32f2f';
      ctx.beginPath();
      ctx.moveTo(-0.12, 0.06);
      ctx.lineTo(0.03, 0.25);
      ctx.lineTo(0.12, 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (o.tag === 'gnomeking') {
        ctx.fillStyle = '#e8b923';
        ctx.beginPath();
        ctx.moveTo(-0.07, 0.12);
        ctx.lineTo(-0.07, 0.19);
        ctx.lineTo(-0.03, 0.15);
        ctx.lineTo(0, 0.21);
        ctx.lineTo(0.03, 0.15);
        ctx.lineTo(0.07, 0.19);
        ctx.lineTo(0.07, 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.035, 0.04, 0.012, 0, Math.PI * 2);
      ctx.arc(0.035, 0.04, 0.012, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
  if (o.fx.charred) {
    ctx.fillStyle = 'rgba(30,24,20,0.55)';
    ctx.fillRect(-1.3, -1, 2.6, 2);
  }
  ctx.restore();
}

/** The haunted attic's ghost (world transform). */
export function drawGhost(R: Renderer, g: Game): void {
  if (!g.fun.ghostVisible) return;
  const ctx = R.ctx, t = R.time;
  const r = roomAt(g.player.x);
  if (r < 0) return;
  const x = roomX0(r) + 9 + Math.sin(t * 0.7) * 5, y = g.rooms.floorY(r) + 2.6 + Math.sin(t * 2) * 0.25;
  ctx.save();
  ctx.globalAlpha = 0.55 + 0.15 * Math.sin(t * 3);
  ctx.fillStyle = '#f4f8ff';
  ctx.beginPath();
  ctx.moveTo(x - 0.6, y - 0.9);
  ctx.lineTo(x - 0.6, y + 0.3);
  ctx.arc(x, y + 0.3, 0.6, Math.PI, 0, true);
  ctx.lineTo(x + 0.6, y - 0.9);
  for (let k = 0; k < 4; k++) ctx.lineTo(x + 0.6 - (k + 0.5) * 0.3, y - 0.9 + (k % 2 ? 0 : 0.2) + Math.sin(t * 5 + k) * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b1b2b';
  ctx.beginPath();
  ctx.ellipse(x - 0.2, y + 0.35, 0.09, 0.14, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 0.2, y + 0.35, 0.09, 0.14, 0, 0, Math.PI * 2);
  ctx.ellipse(x, y - 0.05, 0.12, 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Rain, lightning, disco lights, the bunker alarm (screen transform, after the lighting). */
export function drawOverlays(R: Renderer, g: Game, w: number, h: number): void {
  const ctx = R.ctx, t = R.time;
  const inside = roomAt(g.player.x) >= 0;
  const rain = g.weather.rain;
  if (rain > 0.05 && !inside) {
    ctx.fillStyle = `rgba(40,50,70,${0.18 * rain})`;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(200,220,240,${0.35 + 0.25 * rain})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const n = Math.round(160 * rain);
    for (let k = 0; k < n; k++) {
      const x0 = hash01(k, 11) * (w + 100) - 50;
      const sp = 0.9 + hash01(k, 12) * 0.6;
      const y = ((hash01(k, 13) * h + t * h * 1.6 * sp) % (h + 40)) - 20;
      const x = x0 - (y / h) * 30;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 14 * sp);
    }
    ctx.stroke();
  }
  if (g.weather.flash > 0.02 && !inside) {
    ctx.fillStyle = `rgba(235,240,255,${0.7 * g.weather.flash})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (g.fun.discoT > 0) {
    const cols = ['255,79,163', '255,209,102', '79,195,247', '139,195,74'];
    const a = Math.min(1, g.fun.discoT / 2) * 0.16;
    for (let k = 0; k < 4; k++) {
      const cx = w * (0.5 + 0.4 * Math.sin(t * (1.3 + k * 0.4) + k)), cy = h * (0.45 + 0.3 * Math.cos(t * (1.1 + k * 0.3) + k * 2));
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.45);
      gr.addColorStop(0, `rgba(${cols[k]},${a * 2})`);
      gr.addColorStop(1, `rgba(${cols[k]},0)`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
    }
  }
  if (g.fun.alarmT > 0 && Math.floor(t * 4) % 2 === 0) {
    ctx.fillStyle = 'rgba(255,40,30,0.22)';
    ctx.fillRect(0, 0, w, h);
  }
}
