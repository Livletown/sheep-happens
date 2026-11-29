/** Vector creatures: X eyes, tongue out, skeleton flash; corpses, sword cuts and blood. */
import { CREATURES, isHuman } from '../data/creatures';
import { FIRE, FUNGUS, WET, FROZEN, ELEC, ACID } from '../data/effects';
import { hash01 } from '../core/rng';
import type { Creature, CreaturePart, Obj, StatuePart, CreatureType } from '../entities/types';
import type { Renderer } from './renderer';
import { mix, shade } from './colors';
import { strainDef, MERULE, CORDYCEPS, PUFFBALL, ARMILLAIRE, COPRIN, AMADOU } from '../data/fungi';
import { drawMiniShroom } from './drawGround';
import { drawMerule } from './drawFungi';

type Mode = 'normal' | 'charred' | 'frozen' | 'wet' | 'skeleton' | 'ice' | 'crust' | 'husk' | 'inked' | 'zombie' | 'pale' | 'rotten' | 'bones';

interface Pal {
  body: string; dark: string; head: string; legs: string; accent: string; outline: string;
}
const palCache = new Map<string, Pal>();
function palette(type: CreatureType, mode: Mode): Pal {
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
  else if (mode === 'crust') p = { ...map((s) => mix(s, '#7a4a26', 0.75)), outline: '#3d220f' };
  else if (mode === 'husk') p = { ...map((s) => mix(s, '#d9c79a', 0.8)), outline: '#6b5a3a' };
  else if (mode === 'inked') p = map((s) => mix(s, '#1b1b22', 0.7));
  else if (mode === 'zombie') p = map((s) => mix(s, '#8f9a5a', 0.35));
  else if (mode === 'pale') p = map((s) => mix(s, '#a9ad8c', 0.35));
  else if (mode === 'bones') p = { body: '#ece3cf', dark: '#d6ccb4', head: '#f2eadb', legs: '#e6dcc6', accent: '#ece3cf', outline: '#8a8070' };
  else if (mode === 'rotten') p = { ...map((s) => mix(s, '#6b5a3a', 0.6)), outline: '#3d3020' };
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
    const human = isHuman(type);
    const col = p.role === 'arm' ? (human ? pal.head : pal.legs) : pal.legs;
    roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, p.w / 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.stroke();
    if (p.role === 'arm' && human) {
      // sleeve (police: long sleeves)
      ctx.fillStyle = pal.body;
      const sl = type === 'police' ? 0.34 : 0.2;
      roundRect(ctx, -p.w / 2 - 0.01, p.h / 2 - sl, p.w + 0.02, sl, 0.05);
      ctx.fill();
      ctx.stroke();
    }
    if (p.role === 'leg' && (type === 'sheep' || type === 'cow')) {
      ctx.fillStyle = '#2b2622';
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, 0.08);
    }
    if (p.role === 'leg' && isHuman(type)) {
      ctx.fillStyle = '#2b2622';
      roundRect(ctx, -p.w / 2 - 0.02 + f * 0.03, -p.h / 2 - 0.02, p.w + 0.06, 0.09, 0.04);
      ctx.fill();
    }
    return;
  }
  if (p.role === 'torso') {
    if (type === 'sheep' && face.shorn) {
      // shorn by a sword: a skinny pink sheep (it shivers)
      const sh = Math.sin(t * 40 + id) * 0.01;
      roundRect(ctx, -p.w / 2 + 0.12 + sh, -p.h / 2 + 0.1, p.w - 0.24, p.h - 0.18, 0.15);
      ctx.fillStyle = mix(pal.body, '#f2b8b8', 0.6);
      ctx.fill();
      ctx.stroke();
      return;
    }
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
    // villager / police
    roundRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 0.12);
    ctx.fillStyle = pal.body;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.dark;
    ctx.fillRect(-p.w / 2, -p.h * 0.18, p.w, 0.08);
    ctx.fillStyle = '#e8c547';
    ctx.fillRect(-0.04, -p.h * 0.18, 0.08, 0.08);
    if (type === 'firefighter' || type === 'builder') {
      // reflective stripes
      ctx.fillStyle = type === 'firefighter' ? '#ffe066' : '#e0e0e0';
      ctx.fillRect(-p.w / 2, p.h * 0.05, p.w, 0.06);
      ctx.fillRect(-p.w / 2, -p.h * 0.38, p.w, 0.06);
    } else if (type === 'undertaker') {
      // white shirt, black tie
      ctx.fillStyle = '#f4f4f0';
      ctx.beginPath();
      ctx.moveTo(-0.08, p.h / 2);
      ctx.lineTo(0.08, p.h / 2);
      ctx.lineTo(0, p.h * 0.1);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.fillRect(-0.02, p.h * 0.15, 0.04, p.h * 0.3);
    } else if (type === 'exterminator') {
      // a tank of fungicide on the back
      ctx.fillStyle = '#4caf50';
      roundRect(ctx, -f * 0.36 - 0.08, -0.15, 0.16, 0.42, 0.06);
      ctx.fill();
      ctx.stroke();
    }
    if (type === 'police') {
      // badge, pocket, radio, baton at the belt
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(f * 0.1, p.h * 0.18, 0.055, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 0.015;
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.fillRect(-f * 0.16 - 0.04, p.h * 0.12, 0.08, 0.14);
      ctx.fillStyle = '#2b2622';
      ctx.fillRect(-f * 0.24 - 0.025, -p.h * 0.5, 0.05, 0.34);
    }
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
  } else if (type === 'police') {
    // police cap with a visor and a badge
    ctx.fillStyle = '#6b4226';
    ctx.beginPath();
    ctx.arc(0, 0.04, p.r, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.fill();
    ctx.fillStyle = pal.dark;
    roundRect(ctx, -p.r * 1.0, p.r * 0.45, p.r * 2, 0.2, 0.05);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.fillRect(f > 0 ? 0 : -p.r * 1.25, p.r * 0.42, p.r * 1.25, 0.06);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(-0.04, p.r * 0.55, 0.08, 0.08);
    drawEyes(ctx, f * 0.08, 0.0, f, face, 0.04, pal);
    // stern moustache
    ctx.fillStyle = '#4a2f1c';
    ctx.fillRect(f * 0.02, -0.09, f * 0.15, 0.04);
  } else if (type === 'firefighter' || type === 'exterminator' || type === 'builder' || type === 'undertaker') {
    drawEyes(ctx, f * 0.08, 0.0, f, face, 0.04, pal);
    ctx.lineWidth = 0.03;
    ctx.strokeStyle = pal.outline;
    if (type === 'firefighter') {
      // red helmet with a long back brim
      ctx.fillStyle = '#c62828';
      ctx.beginPath();
      ctx.arc(0, 0.06, p.r * 1.05, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-f * p.r * 1.3, p.r * 0.2, f * p.r * 2.4, 0.06);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-0.04, p.r * 0.55, 0.08, 0.1);
    } else if (type === 'builder') {
      // yellow hard hat
      ctx.fillStyle = '#ffd600';
      ctx.beginPath();
      ctx.arc(0, 0.08, p.r * 0.95, 0.02 * Math.PI, 0.98 * Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-p.r * 1.25, p.r * 0.3, p.r * 2.5, 0.05);
    } else if (type === 'undertaker') {
      // a tall black top hat
      ctx.fillStyle = '#111';
      ctx.fillRect(-p.r * 1.1, p.r * 0.6, p.r * 2.2, 0.05);
      ctx.fillRect(-p.r * 0.7, p.r * 0.6, p.r * 1.4, 0.42);
      ctx.fillStyle = '#5a1010';
      ctx.fillRect(-p.r * 0.7, p.r * 0.7, p.r * 1.4, 0.05);
      // a thin moustache
      ctx.fillStyle = '#2a2a2a';
      ctx.fillRect(f * 0.03, -0.09, f * 0.12, 0.025);
    } else {
      // gas mask and hood
      ctx.fillStyle = '#e8e4d0';
      ctx.beginPath();
      ctx.arc(0, 0.04, p.r * 1.05, 0.05 * Math.PI, 0.95 * Math.PI);
      ctx.fill();
      ctx.fillStyle = '#333';
      ctx.beginPath();
      ctx.ellipse(f * 0.12, -0.08, 0.07, 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9fd3ea';
      ctx.beginPath();
      ctx.arc(f * 0.08, 0.02, 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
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
  zombie: boolean;
  shorn: boolean;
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
  if (face.zombie) {
    // glowing fungal eyes
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(x + f * r * 0.2, y, r * 0.45, 0, Math.PI * 2);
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
const FACE: FaceState = { dead: false, panic: false, zombie: false, shorn: false };
const STATUE_FACE: FaceState = { dead: false, panic: true, zombie: false, shorn: false };
const CORPSE_FACE: FaceState = { dead: true, panic: false, zombie: false, shorn: false };

/** The red flesh of a sword cut along one edge of a box part (local frame). */
function drawCut(ctx: CanvasRenderingContext2D, p: StatuePart): void {
  const c = p.cut ?? 0;
  if (!c) return;
  const horiz = c <= 2; // cut along the top or bottom edge
  const e = c === 1 ? p.h / 2 : c === 2 ? -p.h / 2 : c === 3 ? p.w / 2 : -p.w / 2;
  const len = horiz ? p.w : p.h, th = 0.09;
  ctx.fillStyle = '#b3121b';
  ctx.strokeStyle = '#5a0a0e';
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  if (horiz) ctx.rect(-len / 2, e - th / 2, len, th);
  else ctx.rect(e - th / 2, -len / 2, th, len);
  ctx.fill();
  ctx.stroke();
  // a bit of bone in the middle
  ctx.fillStyle = '#f4ecdc';
  ctx.beginPath();
  if (horiz) ctx.ellipse(0, e, 0.05, 0.03, 0, 0, Math.PI * 2);
  else ctx.ellipse(e, 0, 0.03, 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCreature(R: Renderer, c: Creature, t: number): void {
  const ctx = R.ctx;
  const v = c.fx.v;
  const skeleton = c.skeletonT > 0 && Math.floor(t * 14) % 2 === 0;
  const fu = v[FUNGUS]!, strain = c.fx.strain;
  const mode: Mode = skeleton ? 'skeleton' : c.fx.charred ? 'charred' : v[FROZEN]! > 0.35 ? 'frozen'
    : strain === COPRIN && fu > 0.5 ? 'inked' : c.zombie > 0 ? 'zombie' : strain === MERULE && fu > 0.75 ? 'crust' : v[WET]! > 0.3 ? 'wet' : 'normal';
  const pal = palette(c.type, mode);
  const face = FACE;
  face.dead = c.dead;
  face.zombie = c.zombie > 0 && !c.dead;
  face.shorn = c.shorn;
  face.panic = !c.dead && !face.zombie && (c.panicT > 0 || c.state === 'flee' || c.state === 'burnRun' || c.state === 'held');
  let scale = 1;
  if (c.state === 'acidPop') {
    const u = 1 - c.stateT / 1.1;
    scale = Math.max(0.25, 1 - u * 0.75) * (1 + 0.08 * Math.sin(t * 40));
  } else if (v[ACID]! > 0.2) scale = 1 - 0.08 * v[ACID]!;
  else if (strain === PUFFBALL && fu > 0.4) scale = 1 + (fu - 0.4) * 0.6; // swelling into a balloon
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
  // fungus growing on the creature, one look per species
  if (fu > 0.15 && c.state !== 'acidPop') drawCreatureFungus(R, c, fu, strain, scale, t);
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

function drawCreatureFungus(R: Renderer, c: Creature, fu: number, strain: number, scale: number, t: number): void {
  const ctx = R.ctx, sd = strainDef(strain);
  const tor = c.torso, h = c.head;
  const k = Math.min(1, (fu - 0.15) / 0.75);
  R.xfWorld();
  const top = (tor.shape === 'ball' ? tor.r : tor.h / 2) * scale;
  const half = (tor.shape === 'ball' ? tor.r : tor.w / 2) * scale;
  if (strain === MERULE) {
    // dry rot spreading over the body
    for (let i = 0; i < 2 + Math.round(k * 3); i++) {
      const px = tor.x + (hash01(c.id, i) - 0.5) * half * 1.6, py = tor.y + (hash01(c.id, i + 7) - 0.4) * top * 1.4;
      const r = (0.09 + 0.1 * k) * (0.7 + 0.3 * hash01(c.id, i + 3));
      drawMerule(ctx, px, py, r, c.id * 17 + i, k);
    }
    return;
  }
  if (strain === PUFFBALL) {
    for (let i = 0; i < 3 + Math.round(k * 3); i++) {
      const a = (i / 6) * Math.PI * 2 + c.id;
      const px = tor.x + Math.cos(a) * half * 0.8, py = tor.y + Math.sin(a) * top * 0.8 + top * 0.2;
      const r = (0.07 + 0.18 * k) * (0.6 + 0.4 * hash01(c.id, i));
      ctx.fillStyle = sd.cap;
      ctx.strokeStyle = sd.capDark;
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return;
  }
  if (strain === CORDYCEPS) {
    // orange threads; late stage: a stalk erupts from the head
    if (fu > 0.5) {
      const hr = h.shape === 'ball' ? h.r : h.h / 2;
      const len = (fu - 0.5) * 2 * 0.9;
      ctx.strokeStyle = sd.cap;
      ctx.lineWidth = 0.07;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(h.x, h.y + hr * 0.6);
      ctx.quadraticCurveTo(h.x + 0.2 * Math.sin(t * 2 + c.id), h.y + hr + len * 0.6, h.x - c.facing * 0.1, h.y + hr + len);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = sd.capDark;
      ctx.beginPath();
      ctx.ellipse(h.x - c.facing * 0.1, h.y + hr + len, 0.06, 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (strain === ARMILLAIRE) {
    // a cluster of honey mushrooms on the back; roots down into the ground when rooted
    const bx = tor.x - c.facing * half * 0.6, by = tor.y + top * 0.9;
    for (let i = 0; i < 1 + Math.round(k * 3); i++) drawMiniShroom(ctx, strain, bx + (i - 1) * 0.12, by - 0.02, 0.1 + 0.06 * k, sd.cap, sd.capDark, sd.stem);
    if (c.root) {
      ctx.strokeStyle = '#3a2616';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      for (let i = -1; i <= 1; i++) {
        ctx.moveTo(tor.x + i * 0.12, tor.y - top);
        ctx.quadraticCurveTo(tor.x + i * 0.3, tor.y - top - 0.3, tor.x + i * 0.4, tor.y - top - c.standH - 0.05);
      }
      ctx.stroke();
    }
    return;
  }
  if (strain === COPRIN) {
    const ph = (t * 1.2 + c.id * 0.3) % 1;
    ctx.fillStyle = '#1b1b22';
    for (let i = 0; i < 1 + Math.round(k * 2); i++) {
      ctx.beginPath();
      ctx.arc(tor.x + (hash01(c.id, i) - 0.5) * half, tor.y - top - ((ph + i * 0.3) % 1) * 0.4, 0.03, 0, Math.PI * 2);
      ctx.fill();
    }
    drawMiniShroom(ctx, strain, h.x, h.y + (h.shape === 'ball' ? h.r : h.h / 2) - 0.03, 0.09 + 0.07 * k, sd.cap, sd.capDark, sd.stem);
    return;
  }
  if (strain === AMADOU) {
    const bx = tor.x - c.facing * half, by = tor.y + top * 0.2;
    const bw = 0.1 + 0.12 * k;
    ctx.fillStyle = sd.cap;
    ctx.strokeStyle = sd.capDark;
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(bx, by + bw * 0.5);
    ctx.quadraticCurveTo(bx - c.facing * bw * 1.4, by + bw * 0.45, bx - c.facing * bw * 1.2, by - bw * 0.1);
    ctx.lineTo(bx, by - bw * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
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
  const decay = st.decay ?? 0;
  const mode: Mode = st.kind === 'corpse' ? (st.bones ? 'bones' : o.fx.charred ? 'charred' : decay > 0.6 ? 'rotten' : decay > 0.3 ? 'pale' : 'normal') : st.kind;
  const pal = palette(st.type, mode);
  const face = st.kind === 'corpse' ? CORPSE_FACE : STATUE_FACE;
  const co = Math.cos(o.angle), si = Math.sin(o.angle);
  const parts: StatuePart[] = st.parts;
  for (let pass = 0; pass < 4; pass++) {
    for (const p of parts) {
      if (ORDER[p.role] !== pass) continue;
      const wx = o.x + p.lx * co - p.ly * si, wy = o.y + p.lx * si + p.ly * co;
      R.xfBody(wx, wy, p.la + o.angle);
      drawPart(ctx, st.type, p, pal, st.facing, face, 0, o.id);
      if (p.cut) drawCut(ctx, p);
    }
  }
  if (st.kind === 'husk') {
    // the fungus that ate it: a cordyceps stalk out of the head, or honey caps (armillaire)
    const head = parts.find((q) => q.role === 'head');
    if (!head) return;
    const hx = o.x + head.lx * co - head.ly * si, hy = o.y + head.lx * si + head.ly * co;
    const sd = strainDef(st.strain);
    R.xfWorld();
    if (st.strain === CORDYCEPS) {
      ctx.strokeStyle = sd.cap;
      ctx.lineWidth = 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo(hx + 0.25, hy + 0.6, hx + 0.05, hy + 1.1);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = sd.capDark;
      ctx.beginPath();
      ctx.ellipse(hx + 0.05, hy + 1.1, 0.08, 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      for (let i = 0; i < 4; i++) drawMiniShroom(ctx, st.strain, hx + (i - 1.5) * 0.14, hy + 0.1, 0.13, sd.cap, sd.capDark, sd.stem);
    }
  }
}

const FAKE_FACE: FaceState = { dead: false, panic: false, zombie: false, shorn: false };
/**
 * The wizard in a villager's clothes: the villager sprite (same parts, palette and face),
 * standing with its feet at feetY, walking with a simple limb swing (phase = run phase).
 */
export function drawFakeVillager(R: Renderer, x: number, feetY: number, f: number, phase: number, moving: boolean, t: number): void {
  const ctx = R.ctx;
  const def = CREATURES.villager;
  const pal = palette('villager', 'normal');
  let legH = 0, hipY = 0;
  for (const p of def.parts) if (p.role === 'leg') {
    legH = p.h;
    hipY = p.ay;
  }
  const cx = x, cy = feetY + legH - hipY;
  for (let pass = 0; pass < 4; pass++) {
    for (const p of def.parts) {
      if (ORDER[p.role] !== pass) continue;
      const sw = moving ? Math.sin(phase) * (p.role === 'leg' ? 0.5 : p.role === 'arm' ? -0.6 : 0) * p.side * f : p.role === 'arm' ? 0.05 * Math.sin(t * 2) * p.side : 0;
      const ax = p.role === 'torso' ? 0 : p.ax * f, ay = p.role === 'torso' ? 0 : p.ay;
      const dx = p.x * f - ax, dy = p.y - ay;
      const co = Math.cos(sw), si = Math.sin(sw);
      R.xfBody(cx + ax + dx * co - dy * si, cy + ay + dx * si + dy * co, sw);
      drawPart(ctx, 'villager', p, pal, f, FAKE_FACE, t, 7);
    }
  }
  R.xfWorld();
}
