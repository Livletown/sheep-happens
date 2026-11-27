/** Goofy vector creatures. Never gory: X eyes, tongue out, skeleton flash, puffs. */
import { CREATURES } from '../data/creatures';
import { FIRE, FUNGUS, WET, FROZEN, ELEC, ACID } from '../data/effects';
import { hash01 } from '../core/rng';
import type { Creature, CreaturePart, Obj, StatuePart, CreatureType } from '../entities/types';
import type { Renderer } from './renderer';
import { mix, shade } from './colors';

interface Pal {
  body: string; dark: string; head: string; legs: string; accent: string; outline: string;
}
const palCache = new Map<string, Pal>();
function palette(type: CreatureType, mode: 'normal' | 'charred' | 'frozen' | 'wet' | 'skeleton' | 'ice'): Pal {
  const key = type + mode;
  const hit = palCache.get(key);
  if (hit) return hit;
  const c = CREATURES[type].colors;
  let p: Pal = { ...c, outline: '#2b2622' };
  const map = (f: (s: string) => string): Pal => ({ body: f(c.body), dark: f(c.dark), head: f(c.head), legs: f(c.legs), accent: f(c.accent), outline: '#2b2622' });
  if (mode === 'charred') p = map((s) => mix(s, '#2b2420', 0.78));
  else if (mode === 'frozen') p = { ...map((s) => mix(s, '#cdeeff', 0.6)), outline: '#ffffff' };
  else if (mode === 'wet') p = map((s) => shade(s, 0.82));
  else if (mode === 'skeleton') p = { body: '#1d1b1a', dark: '#1d1b1a', head: '#1d1b1a', legs: '#1d1b1a', accent: '#1d1b1a', outline: '#fff7b0' };
  else if (mode === 'ice') p = { ...map((s) => mix(s, '#bfe6fb', 0.7)), outline: '#e8f8ff' };
  palCache.set(key, p);
  return p;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

interface PartLike {
  role: CreaturePart['role'];
  shape: 'box' | 'ball';
  w: number; h: number; r: number;
  side: number;
}

/** Draw one part in its local frame (y up). */
function drawPart(ctx: CanvasRenderingContext2D, type: CreatureType, p: PartLike, pal: Pal, f: number, face: FaceState, t: number, id: number): void {
  ctx.lineWidth = 0.04;
  ctx.strokeStyle = pal.outline;
  if (p.role === 'leg' || p.role === 'arm') {
    const col = p.role === 'arm' ? (type === 'villager' ? pal.head : pal.legs) : pal.legs;
    roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, p.w / 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.stroke();
    if (p.role === 'arm' && type === 'villager') {
      // sleeve
      ctx.fillStyle = pal.body;
      roundRect(ctx, -p.w / 2 - 0.01, p.h / 2 - 0.2, p.w + 0.02, 0.2, 0.05);
      ctx.fill();
      ctx.stroke();
    }
    if (p.role === 'leg' && (type === 'sheep' || type === 'cow')) {
      ctx.fillStyle = '#2b2622';
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, 0.08);
    }
    if (p.role === 'leg' && type === 'villager') {
      ctx.fillStyle = '#2b2622';
      roundRect(ctx, -p.w / 2 - 0.02 + f * 0.03, -p.h / 2 - 0.02, p.w + 0.06, 0.09, 0.04);
      ctx.fill();
    }
    return;
  }
  if (p.role === 'torso') {
    if (type === 'sheep') {
      ctx.fillStyle = pal.body;
      ctx.beginPath();
      const w = p.w / 2, h = p.h / 2;
      for (let i = 0; i < 5; i++) {
        const x = -w + 0.15 + (i * (2 * w - 0.3)) / 4;
        ctx.moveTo(x + 0.22, h * 0.25);
        ctx.arc(x, h * 0.25, 0.22, 0, Math.PI * 2);
        ctx.moveTo(x + 0.2, -h * 0.3);
        ctx.arc(x, -h * 0.3, 0.2, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const x = -w + 0.15 + (i * (2 * w - 0.3)) / 4;
        ctx.moveTo(x + 0.21, h * 0.25);
        ctx.arc(x, h * 0.25, 0.21, 0, Math.PI * 2);
        ctx.moveTo(x + 0.19, -h * 0.3);
        ctx.arc(x, -h * 0.3, 0.19, 0, Math.PI * 2);
      }
      ctx.fill();
      return;
    }
    if (type === 'chicken') {
      ctx.fillStyle = pal.body;
      ctx.beginPath();
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // tail
      ctx.beginPath();
      ctx.moveTo(-f * p.r * 0.8, 0.05);
      ctx.lineTo(-f * p.r * 1.35, 0.3);
      ctx.lineTo(-f * p.r * 1.1, -0.02);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // wing
      ctx.fillStyle = pal.dark;
      ctx.beginPath();
      const flap = face.panic ? Math.sin(t * 30 + id) * 0.5 : 0;
      ctx.ellipse(-f * 0.03, -0.02, 0.15, 0.09, f * (0.3 + flap), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (type === 'cow') {
      roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 0.25);
      ctx.fillStyle = pal.body;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pal.dark;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse((hash01(id, i) - 0.5) * p.w * 0.7, (hash01(id, i + 5) - 0.5) * p.h * 0.5, 0.17 + 0.07 * hash01(id, i + 9), 0.12, hash01(id, i + 2), 0, Math.PI * 2);
        ctx.fill();
      }
      // udder + tail
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.ellipse(-f * 0.2, -p.h / 2, 0.12, 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.outline;
      ctx.beginPath();
      ctx.moveTo(-f * p.w / 2, p.h * 0.3);
      ctx.quadraticCurveTo(-f * (p.w / 2 + 0.2), p.h * 0.1, -f * (p.w / 2 + 0.12), -p.h * 0.2);
      ctx.stroke();
      return;
    }
    // villager
    roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 0.12);
    ctx.fillStyle = pal.body;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-p.w / 2, -p.h * 0.18, p.w, 0.08);
    ctx.fillStyle = '#e8c547';
    ctx.fillRect(-0.04, -p.h * 0.18, 0.08, 0.08);
    return;
  }
  // head
  if (type === 'cow') {
    roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 0.14);
    ctx.fillStyle = pal.head;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.accent;
    roundRect(ctx, f > 0 ? p.w / 2 - 0.22 : -p.w / 2, -p.h / 2, 0.22, p.h * 0.55, 0.08);
    ctx.fill();
    ctx.stroke();
    // horns + ear
    ctx.fillStyle = '#efe3cf';
    ctx.beginPath();
    ctx.moveTo(-0.08, p.h / 2);
    ctx.lineTo(-0.14, p.h / 2 + 0.15);
    ctx.lineTo(0.0, p.h / 2);
    ctx.fill();
    ctx.stroke();
    drawEyes(ctx, f * 0.02, 0.06, f, face, 0.05, pal);
    return;
  }
  ctx.fillStyle = pal.head;
  ctx.beginPath();
  ctx.arc(0, 0, p.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (type === 'sheep') {
    ctx.fillStyle = pal.head;
    ctx.beginPath();
    ctx.ellipse(-f * 0.1, 0.1, 0.12, 0.05, -f * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.arc(-f * 0.04, 0.17, 0.09, 0, Math.PI * 2);
    ctx.fill();
    drawEyes(ctx, f * 0.07, 0.03, f, face, 0.045, pal, true);
  } else if (type === 'chicken') {
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(-f * 0.02, p.r + 0.02, 0.05, 0, Math.PI * 2);
    ctx.arc(f * 0.05, p.r + 0.01, 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f0a32b';
    ctx.beginPath();
    ctx.moveTo(f * p.r * 0.8, 0.02);
    ctx.lineTo(f * (p.r + 0.12), -0.02);
    ctx.lineTo(f * p.r * 0.8, -0.07);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.ellipse(f * p.r * 0.6, -0.09, 0.03, 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    drawEyes(ctx, f * 0.04, 0.03, f, face, 0.03, pal);
  } else {
    // villager: hair + hat
    ctx.fillStyle = '#6b4226';
    ctx.beginPath();
    ctx.arc(0, 0.05, p.r, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.fill();
    ctx.fillStyle = pal.accent;
    ctx.fillRect(-p.r * 1.15, p.r * 0.55, p.r * 2.3, 0.06);
    roundRect(ctx, -p.r * 0.7, p.r * 0.55, p.r * 1.4, 0.18, 0.05);
    ctx.fill();
    drawEyes(ctx, f * 0.08, 0.0, f, face, 0.04, pal);
    // mouth
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    if (face.dead) {
      ctx.moveTo(f * 0.02, -0.12);
      ctx.lineTo(f * 0.14, -0.1);
    } else if (face.panic) {
      ctx.fillStyle = '#5a1f1a';
      ctx.ellipse(f * 0.1, -0.11, 0.045, 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
    } else ctx.arc(f * 0.08, -0.08, 0.05, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
}

interface FaceState {
  dead: boolean;
  panic: boolean;
}

function drawEyes(ctx: CanvasRenderingContext2D, x: number, y: number, f: number, face: FaceState, r: number, pal: Pal, white = false): void {
  if (face.dead) {
    ctx.strokeStyle = white ? '#ffffff' : '#2b2622';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x - r, y + r);
    ctx.lineTo(x + r, y - r);
    ctx.stroke();
    // tongue
    ctx.fillStyle = '#ff6b8b';
    ctx.beginPath();
    ctx.ellipse(x + f * r * 0.8, y - r * 2.6, r * 0.55, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, r * (face.panic ? 1.35 : 1), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.outline === '#ffffff' ? '#9fd4ee' : '#2b2622';
  ctx.lineWidth = 0.015;
  ctx.stroke();
  ctx.fillStyle = '#1d1b1a';
  ctx.beginPath();
  ctx.arc(x + f * r * 0.35, y, r * (face.panic ? 0.35 : 0.5), 0, Math.PI * 2);
  ctx.fill();
}

const ORDER: Record<CreaturePart['role'], number> = { arm: 0, leg: 1, torso: 2, head: 3 };
const FACE: FaceState = { dead: false, panic: false };
const STATUE_FACE: FaceState = { dead: false, panic: true };

export function drawCreature(R: Renderer, c: Creature, t: number): void {
  const ctx = R.ctx;
  const v = c.fx.v;
  const skeleton = c.skeletonT > 0 && Math.floor(t * 14) % 2 === 0;
  const mode = skeleton ? 'skeleton' : c.fx.charred ? 'charred' : v[FROZEN]! > 0.35 ? 'frozen' : v[WET]! > 0.3 ? 'wet' : 'normal';
  const pal = palette(c.type, mode);
  const face = FACE;
  face.dead = c.dead;
  face.panic = !c.dead && (c.panicT > 0 || c.state === 'flee' || c.state === 'burnRun' || c.state === 'held');
  let scale = 1;
  if (c.state === 'acidPop') {
    const u = 1 - c.stateT / 1.1;
    scale = Math.max(0.25, 1 - u * 0.75) * (1 + 0.08 * Math.sin(t * 40));
  } else if (v[ACID]! > 0.2) scale = 1 - 0.08 * v[ACID]!;
  const cx = c.torso.x, cy = c.torso.y;
  // draw back limbs first
  const parts = c.parts;
  for (let pass = 0; pass < 4; pass++) {
    for (const p of parts) {
      if (ORDER[p.role] !== pass) continue;
      // the far-side limb is drawn first & a bit darker
      const px = cx + (p.x - cx) * scale, py = cy + (p.y - cy) * scale;
      R.xfBody(px, py, p.angle, scale);
      if ((p.role === 'leg' || p.role === 'arm') && p.side * c.facing < 0 && !skeleton) ctx.globalAlpha = 0.85;
      drawPart(ctx, c.type, p, pal, c.facing, face, t, c.id);
      ctx.globalAlpha = 1;
      if (skeleton) drawBones(ctx, p);
    }
  }
  // mushroom on the head (fungus)
  if (v[FUNGUS]! > 0.3 && c.state !== 'acidPop') {
    const h = c.head;
    const s = 0.08 + 0.22 * Math.min(1, (v[FUNGUS]! - 0.3) / 0.6);
    R.xfBody(h.x, h.y, h.angle * 0.5, scale);
    const top = (h.shape === 'ball' ? h.r : h.h / 2) - 0.02;
    ctx.fillStyle = '#efe3cf';
    ctx.strokeStyle = '#2b2622';
    ctx.lineWidth = 0.03;
    ctx.fillRect(-s * 0.22, top, s * 0.44, s * 0.9);
    ctx.strokeRect(-s * 0.22, top, s * 0.44, s * 0.9);
    ctx.fillStyle = '#d6453a';
    ctx.beginPath();
    ctx.arc(0, top + s * 0.9, s, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-s * 0.4, top + s * 1.3, s * 0.15, 0, Math.PI * 2);
    ctx.arc(s * 0.35, top + s * 1.45, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  R.xfWorld();
  // frozen outline sparkle + icicles under torso
  if (v[FROZEN]! > 0.5 && !c.dead) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      const a = t * 2 + i * 2.1 + c.id;
      ctx.fillRect(cx + Math.cos(a) * 0.5 - 0.025, cy + Math.sin(a) * 0.4 - 0.025, 0.05, 0.05);
    }
  }
  if (v[ELEC]! > 0.2 || c.skeletonT > 0) {
    ctx.strokeStyle = '#fff27a';
    ctx.lineWidth = 0.05;
    const seed = R.frame >> 1;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      let x = cx - 0.6, y = cy + (hash01(c.id + k, seed) - 0.5) * 0.8;
      ctx.moveTo(x, y);
      for (let i = 1; i <= 5; i++) {
        x = cx - 0.6 + i * 0.24;
        y = cy + (hash01(c.id + k * 7 + i, seed) - 0.5) * 0.9;
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  if (v[FIRE]! > 0.15 || c.state === 'burnRun') {
    const h = c.head;
    const top = h.y + (h.shape === 'ball' ? h.r : h.h / 2);
    R.flame(h.x, top - 0.05, 0.12, 0.35 + 0.15 * Math.sin(t * 15 + c.id), c.id);
    R.flame(cx, cy + 0.2, 0.18, 0.4 + 0.2 * Math.sin(t * 13 + c.id * 2), c.id + 3);
  }
  // "!" bubble
  if (face.panic && c.state !== 'acidPop') {
    const h = c.head;
    const bx = h.x + c.facing * 0.1, by = h.y + 0.75 + 0.05 * Math.sin(t * 12 + c.id);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2b2622';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.arc(bx, by, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e23b2e';
    ctx.fillRect(bx - 0.03, by - 0.03, 0.06, 0.15);
    ctx.beginPath();
    ctx.arc(bx, by - 0.09, 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  // smoke wisps for charred
  if (c.fx.charred && Math.floor(t * 3 + c.id) % 2 === 0) {
    ctx.fillStyle = 'rgba(90,85,82,0.5)';
    ctx.beginPath();
    ctx.arc(cx + Math.sin(t * 2 + c.id) * 0.15, cy + 0.7 + ((t * 0.6) % 0.6), 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBones(ctx: CanvasRenderingContext2D, p: PartLike): void {
  ctx.strokeStyle = '#fff7e0';
  ctx.fillStyle = '#fff7e0';
  ctx.lineWidth = 0.075;
  ctx.beginPath();
  if (p.role === 'head') {
    const r = p.shape === 'ball' ? p.r : Math.min(p.w, p.h) / 2;
    ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d1b1a';
    ctx.beginPath();
    ctx.arc(-r * 0.25, r * 0.1, r * 0.17, 0, Math.PI * 2);
    ctx.arc(r * 0.25, r * 0.1, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (p.role === 'torso') {
    const w = p.shape === 'ball' ? p.r : p.w / 2, h = p.shape === 'ball' ? p.r : p.h / 2;
    ctx.moveTo(-w * 0.8, 0);
    ctx.lineTo(w * 0.8, 0);
    for (let i = -2; i <= 2; i++) {
      ctx.moveTo((i * w) / 3, -h * 0.6);
      ctx.lineTo((i * w) / 3, h * 0.6);
    }
    ctx.stroke();
    return;
  }
  ctx.moveTo(0, -p.h / 2 + 0.04);
  ctx.lineTo(0, p.h / 2 - 0.04);
  ctx.stroke();
}

/** Frozen creature pose inside an ice statue. */
export function drawStatueParts(R: Renderer, o: Obj): void {
  const st = o.statue;
  if (!st) return;
  const ctx = R.ctx;
  const pal = palette(st.type, 'ice');
  const face = STATUE_FACE;
  const co = Math.cos(o.angle), si = Math.sin(o.angle);
  const parts: StatuePart[] = st.parts;
  for (let pass = 0; pass < 4; pass++) {
    for (const p of parts) {
      if (ORDER[p.role] !== pass) continue;
      const wx = o.x + p.lx * co - p.ly * si, wy = o.y + p.lx * si + p.ly * co;
      R.xfBody(wx, wy, p.la + o.angle);
      drawPart(ctx, st.type, p, pal, st.facing, face, 0, o.id);
    }
  }
}
