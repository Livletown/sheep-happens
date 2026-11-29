/**
 * Building interiors (painted walls, windows, the exit door, each shop's own wall decor) and the
 * things lying around to be found (tools, weapons, potions, wild mushrooms). The furniture and the
 * people in a room are real objects / creatures drawn by the normal renderer.
 */
import { BUILDINGS, underground, type BuildingId } from '../data/buildings';
import { POTIONS, TOOLS, WEAPONS } from '../data/tools';
import { strainDef } from '../data/fungi';
import { ROOM_W, ROOM_H, ROOM_EXIT_DX, ROOM_STAIRS_DX, roomX0, roomAt } from '../core/world';
import type { Game } from '../game';
import { PRISON_ROOM, GATE_DX, PRISON_EXIT_DX, KEY_DX } from '../entities/prison';
import type { Renderer } from './renderer';
import { mix } from './colors';
import { drawMiniShroom } from './drawGround';
import { hash01 } from '../core/rng';
import { drawMerule } from './drawFungi';

const STAIR_NAMES = { up: 'DEEPER', down: 'BACK UP' };

function text(R: Renderer, s: string, x: number, y: number, sizeM: number, fill: string, weight = 900): void {
  const ctx = R.ctx, cam = R.cam;
  ctx.save();
  ctx.setTransform(R.k, 0, 0, R.k, 0, 0);
  ctx.font = `${weight} ${Math.max(6, sizeM * cam.ppm)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fill;
  ctx.fillText(s, cam.toScreenX(x), cam.toScreenY(y));
  ctx.restore();
}

export function drawRoom(R: Renderer, g: Game, i: number): void {
  const ctx = R.ctx;
  if (i === PRISON_ROOM) {
    drawPrison(R, g);
    return;
  }
  const door = g.rooms.building(i);
  const id: BuildingId = door?.bid ?? 'townhouse';
  const def = BUILDINGS[id];
  const storey = g.rooms.storey(i);
  const room = g.rooms.def(i);
  const x0 = roomX0(i), x1 = x0 + ROOM_W, f = g.rooms.floorY(i), top = f + ROOM_H;
  // what happened to the building outside shows inside too (soot, char, rot)
  const sc = (c: string): string => {
    let o = c;
    if (door) {
      if (door.burnt > 0.05) o = mix(o, '#2b2420', door.burnt * 0.75);
      if (door.soot > 0.05) o = mix(o, '#4a4442', door.soot * 0.3);
      if (door.rot > 0.1) o = mix(o, '#7a4a26', door.rot * 0.4);
      if (door.frost > 0.1) o = mix(o, '#eef8ff', door.frost * 0.4);
    }
    return o;
  };
  R.xfWorld();
  // thick walls around, then the wallpaper
  ctx.fillStyle = sc('#5a4638');
  ctx.fillRect(x0 - 3, f - 2, ROOM_W + 6, ROOM_H + 5);
  const cave = underground(def);
  if (def.interior === 'cave') caveWalls(R, x0, f, top, storey, door ? door.seed : 0, R.time);
  else if (def.interior === 'sewer') sewerWalls(R, x0, f, top, storey, R.time);
  else if (def.interior === 'bunker') bunkerWalls(R, x0, f, top, storey, R.time);
  else {
    ctx.fillStyle = sc(room?.wall ?? '#e6d3b8');
    ctx.fillRect(x0, f - 0.1, ROOM_W, ROOM_H + 0.1);
    ctx.fillStyle = sc(room?.wainscot ?? '#8b5e34');
    ctx.fillRect(x0, f - 0.1, ROOM_W, 1.0);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x0, f + 0.9, ROOM_W, 0.06);
    // ceiling beams
    ctx.fillStyle = sc('#6b4a2e');
    ctx.fillRect(x0, top - 0.35, ROOM_W, 0.35);
    for (let k = 1; k < 6; k++) ctx.fillRect(x0 + (ROOM_W * k) / 6 - 0.12, top - 0.7, 0.24, 0.7);
  }
  // windows onto the street (none underground)
  for (const u of cave ? [] : [0.32, 0.72]) {
    const wx = x0 + ROOM_W * u;
    ctx.fillStyle = door && door.burnt > 0.5 ? '#2a2220' : '#bfe6f5';
    ctx.fillRect(wx - 0.9, f + 2.3, 1.8, 1.9);
    ctx.strokeStyle = sc('#6b4a2e');
    ctx.lineWidth = 0.12;
    ctx.strokeRect(wx - 0.9, f + 2.3, 1.8, 1.9);
    ctx.beginPath();
    ctx.moveTo(wx, f + 2.3);
    ctx.lineTo(wx, f + 4.2);
    ctx.moveTo(wx - 0.9, f + 3.25);
    ctx.lineTo(wx + 0.9, f + 3.25);
    ctx.stroke();
  }
  const here = roomAt(g.player.x) === i ? g.rooms.spotAt(g.player.x) : null;
  const ex = x0 + ROOM_EXIT_DX;
  if (storey === 0) {
    // the street door
    ctx.fillStyle = '#7a5634';
    ctx.fillRect(ex - 0.65, f - 0.05, 1.3, 2.3);
    ctx.strokeStyle = here === 'exit' ? '#ffe066' : '#3d2a1a';
    ctx.lineWidth = here === 'exit' ? 0.14 : 0.08;
    ctx.strokeRect(ex - 0.65, f - 0.05, 1.3, 2.3);
    ctx.fillStyle = '#2f9e5a';
    ctx.fillRect(ex - 0.45, f + 2.45, 0.9, 0.35);
    text(R, 'EXIT', ex, f + 2.62, 0.25, '#ffffff');
    R.xfWorld();
  } else stairs(R, ex, f, false, here === 'down', door ? door.burnt : 0, cave);
  // the stairs up (gone once the building burnt)
  if (door && storey + 1 < door.floors) stairs(R, x0 + ROOM_STAIRS_DX, f, true, here === 'up', door.burnt, cave);
  if (storey > 0 && !cave) {
    text(R, 'FLOOR ' + storey, x0 + ROOM_W * 0.52, f + 5.35, 0.5, sc('#6b5a44'));
    R.xfWorld();
  } else if (def.sign) {
    text(R, def.sign, x0 + ROOM_W * 0.52, f + 5.35, 0.75, sc(def.signColor));
    R.xfWorld();
  }
  if (storey === 0) decor(R, id, x0, f, sc);
  decor2(R, id, storey, x0, f, sc);
  if (door) buildingState(R, door, x0, f, top);
}

/** What happens to the building shows in its room: fire, smoke, rot, frost, cracks, holes. */
function buildingState(R: Renderer, b: { seed: number; fire: number; burnt: number; rot: number; strain: number; shroom: number; frost: number; damage: number; etched: number; elec: number }, x0: number, f: number, top: number): void {
  const ctx = R.ctx, t = R.time;
  if (b.damage > 0.25) {
    ctx.strokeStyle = 'rgba(50,38,30,0.8)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    for (let k = 0; k < Math.round(b.damage * 7); k++) {
      let px = x0 + hash01(b.seed, k + 300) * ROOM_W, py = top - 0.4;
      ctx.moveTo(px, py);
      for (let j = 0; j < 5; j++) {
        px += (hash01(b.seed, k * 9 + j + 310) - 0.5) * 0.6;
        py -= 0.4;
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    if (b.damage > 0.7) {
      // blown through: daylight shows through holes in the wall
      for (let k = 0; k < 2; k++) {
        const hx = x0 + ROOM_W * (0.2 + 0.6 * hash01(b.seed, k + 320)), hy = f + 3.6 + hash01(b.seed, k + 321) * 1.6;
        ctx.fillStyle = '#9fd3ee';
        ctx.beginPath();
        ctx.ellipse(hx, hy, 0.9 * b.damage, 0.6 * b.damage, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5a4638';
        ctx.lineWidth = 0.12;
        ctx.stroke();
      }
    }
  }
  if (b.rot > 0.15) {
    for (let k = 0; k < Math.round(b.rot * 9); k++) {
      const px = x0 + hash01(b.seed, k + 400) * ROOM_W, py = f + 1 + hash01(b.seed, k + 401) * 4 * b.rot;
      const r = 0.3 + 0.45 * hash01(b.seed, k + 402) * b.rot;
      drawMerule(ctx, px, py, r, b.seed + k * 11, Math.min(1, b.rot * 1.3 - k * 0.04));
    }
  }
  if (b.shroom > 0.2) {
    const sd = strainDef(b.strain);
    for (let k = 0; k < Math.round(b.shroom * 6); k++) drawMiniShroom(ctx, b.strain, x0 + 0.5 + hash01(b.seed, k + 450) * (ROOM_W - 1), f + 1.0, 0.16, sd.cap, sd.capDark, sd.stem);
  }
  if (b.etched > 0.1) {
    ctx.strokeStyle = 'rgba(140,200,70,0.7)';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (let k = 0; k < Math.round(b.etched * 8); k++) {
      const px = x0 + hash01(b.seed, k + 500) * ROOM_W;
      ctx.moveTo(px, top - 0.5);
      ctx.lineTo(px + 0.05, f + 1);
    }
    ctx.stroke();
  }
  if (b.frost > 0.3) {
    ctx.fillStyle = 'rgba(240,250,255,0.9)';
    const n = Math.round(b.frost * 16);
    for (let k = 0; k < n; k++) {
      const px = x0 + (k + 0.5) * (ROOM_W / n);
      ctx.beginPath();
      ctx.moveTo(px - 0.08, top - 0.35);
      ctx.lineTo(px + 0.08, top - 0.35);
      ctx.lineTo(px, top - 0.6 - 0.5 * hash01(b.seed, k + 600) * b.frost);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = `rgba(235,248,255,${0.25 * b.frost})`;
    ctx.fillRect(x0, f, ROOM_W, top - f);
  }
  // a ceiling lamp (flickers with lightning, out once the building burnt)
  const lx = x0 + ROOM_W * 0.52;
  ctx.strokeStyle = '#2b2622';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(lx, top - 0.35);
  ctx.lineTo(lx, top - 1.1);
  ctx.stroke();
  const on = b.burnt < 0.6 && (b.elec > 0.2 ? Math.sin(t * 40) > 0 : true);
  ctx.fillStyle = on ? '#fff3b0' : '#4a4038';
  ctx.beginPath();
  ctx.arc(lx, top - 1.2, 0.18, 0, Math.PI * 2);
  ctx.fill();
  if (on) {
    ctx.fillStyle = b.elec > 0.2 ? 'rgba(255,246,176,0.25)' : 'rgba(255,246,176,0.1)';
    ctx.beginPath();
    ctx.arc(lx, top - 1.2, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (b.fire > 0.3) {
    // the building is on fire: smoke under the ceiling, flames along the walls and around the windows
    const sh = 0.6 + b.fire * 1.6;
    ctx.fillStyle = `rgba(45,38,36,${0.35 + b.fire * 0.35})`;
    ctx.fillRect(x0, top - sh, ROOM_W, sh);
    ctx.fillStyle = `rgba(255,120,40,${0.08 + 0.06 * Math.sin(t * 7)})`;
    ctx.fillRect(x0, f, ROOM_W, top - f);
    const n = 3 + Math.round(b.fire * 5);
    for (let k = 0; k < n; k++) {
      const fx = x0 + 0.4 + hash01(b.seed, k + 700) * (ROOM_W - 0.8);
      const fy = k % 3 === 0 ? f + 2.3 : f + 0.05;
      R.flame(fx, fy, 0.35 + b.fire * 0.3, 0.9 + b.fire * 1.6 * (0.8 + 0.2 * Math.sin(t * 5 + k)), b.seed + k);
    }
  }
  R.xfWorld();
}

/** Inside a cave / mine: rough rock walls, stalactites, glowing crystals, darker the deeper you go. */
function caveWalls(R: Renderer, x0: number, f: number, top: number, depth: number, seed: number, t: number): void {
  const ctx = R.ctx;
  ctx.fillStyle = depth > 0 ? '#2e2a26' : '#3d3833';
  ctx.beginPath();
  ctx.moveTo(x0 - 0.5, f - 0.2);
  for (let k = 0; k <= 12; k++) ctx.lineTo(x0 + (ROOM_W * k) / 12, top - 0.2 - hash01(seed + depth, k) * 1.2);
  ctx.lineTo(x0 + ROOM_W + 0.5, f - 0.2);
  ctx.closePath();
  ctx.fill();
  // rock strata
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  for (let k = 1; k < 5; k++) {
    const y = f + k * 1.1;
    ctx.moveTo(x0, y + hash01(seed, k) * 0.3);
    ctx.quadraticCurveTo(x0 + ROOM_W / 2, y - 0.4 + hash01(seed, k + 9) * 0.8, x0 + ROOM_W, y + hash01(seed, k + 4) * 0.3);
  }
  ctx.stroke();
  // stalactites
  ctx.fillStyle = '#4a443e';
  for (let k = 0; k < 14; k++) {
    const sx = x0 + 0.6 + hash01(seed + 3, k) * (ROOM_W - 1.2), len = 0.4 + hash01(seed + 4, k) * 1.2;
    ctx.beginPath();
    ctx.moveTo(sx - 0.18, top - 0.3);
    ctx.lineTo(sx + 0.18, top - 0.3);
    ctx.lineTo(sx, top - 0.3 - len);
    ctx.closePath();
    ctx.fill();
  }
  // glowing crystals in the walls
  for (let k = 0; k < 6; k++) {
    const cx = x0 + 1 + hash01(seed + 7, k) * (ROOM_W - 2), cy = f + 1 + hash01(seed + 8, k) * 3.5;
    const glow = 0.35 + 0.2 * Math.sin(t * 1.5 + k);
    ctx.fillStyle = `rgba(140,220,255,${glow * 0.35})`;
    ctx.beginPath();
    ctx.arc(cx, cy, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = k % 2 ? '#9fe0ff' : '#c9a0ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 0.3);
    ctx.lineTo(cx + 0.12, cy);
    ctx.lineTo(cx, cy - 0.2);
    ctx.lineTo(cx - 0.12, cy);
    ctx.closePath();
    ctx.fill();
  }
}

/** A flight of stairs going up (right side) or coming down from above (left side). */
function stairs(R: Renderer, x: number, f: number, up: boolean, lit: boolean, burnt: number, cave = false): void {
  const ctx = R.ctx;
  const gone = up && burnt >= 0.5;
  const n = 7, w = 1.6, h = 3.0;
  ctx.fillStyle = gone ? '#2b2420' : '#7a5634';
  ctx.strokeStyle = lit ? '#ffe066' : '#3d2a1a';
  ctx.lineWidth = lit ? 0.12 : 0.05;
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    if (gone && k % 2 === 1) continue; // burnt steps
    const sx = up ? x - w / 2 + (k * w) / n : x + w / 2 - ((k + 1) * w) / n;
    ctx.rect(sx, f + (k * h) / n, w / n + 0.02, 0.12);
  }
  ctx.fill();
  ctx.stroke();
  // the banister
  ctx.strokeStyle = gone ? '#1d1714' : '#5a4030';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  ctx.moveTo(up ? x - w / 2 : x + w / 2, f + 0.9);
  ctx.lineTo(up ? x + w / 2 : x - w / 2, f + h + 0.9);
  ctx.stroke();
  text(R, gone ? 'BURNT' : cave ? (up ? STAIR_NAMES.up : STAIR_NAMES.down) : up ? 'UP' : 'DOWN', x, f + h + 1.4, 0.28, gone ? '#8a3a2a' : '#fffaf0');
  R.xfWorld();
}

/** Each shop's painted wall decor. */
function decor(R: Renderer, id: BuildingId, x0: number, f: number, sc: (c: string) => string): void {
  const ctx = R.ctx, t = R.time;
  switch (id) {
    case 'police': {
      // wanted posters: guess who
      for (const u of [8.5, 10.2]) {
        const px = x0 + u;
        ctx.fillStyle = sc('#f2e6c8');
        ctx.fillRect(px - 0.55, f + 1.6, 1.1, 1.4);
        ctx.fillStyle = '#6e5a43';
        ctx.beginPath();
        ctx.moveTo(px - 0.35, f + 2.3);
        ctx.lineTo(px + 0.35, f + 2.3);
        ctx.lineTo(px + 0.05, f + 2.85);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#d9d4c8';
        ctx.beginPath();
        ctx.arc(px, f + 2.05, 0.22, 0, Math.PI);
        ctx.fill();
        text(R, 'WANTED', px, f + 1.78, 0.17, '#7a1c17');
        R.xfWorld();
      }
      break;
    }
    case 'bakery':
      for (let k = 0; k < 2; k++) {
        const sy = f + 1.9 + k * 0.9;
        ctx.fillStyle = sc('#8b5e34');
        ctx.fillRect(x0 + 2.6, sy, 2.6, 0.1);
        ctx.fillStyle = sc('#d69a5c');
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          ctx.ellipse(x0 + 2.95 + j * 0.62, sy + 0.24, 0.26, 0.14, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 'apothecary':
      for (let k = 0; k < 3; k++) {
        const sy = f + 2 + k * 0.75;
        ctx.fillStyle = sc('#6b4a2e');
        ctx.fillRect(x0 + 12.5, sy, 4.6, 0.08);
        for (let j = 0; j < 7; j++) {
          ctx.fillStyle = ['#6cd43a', '#c46a1f', '#2f8fe8', '#ff6a1f', '#7fd8ff'][(j + k) % 5]!;
          ctx.fillRect(x0 + 12.7 + j * 0.63, sy + 0.08, 0.28, 0.42);
        }
      }
      break;
    case 'museum':
      for (const [u, c] of [[3.2, '#7cb84d'], [6.8, '#5aa9f0'], [15.5, '#d9a326']] as const) {
        ctx.fillStyle = '#c9a227';
        ctx.fillRect(x0 + u - 0.85, f + 2.2, 1.7, 1.3);
        ctx.fillStyle = sc(c);
        ctx.fillRect(x0 + u - 0.7, f + 2.35, 1.4, 1.0);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(x0 + u + 0.3, f + 3.05, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'pawnshop':
      for (let k = 0; k < 3; k++) {
        const cx = x0 + 3.5 + k * 1.3, cy = f + 3.6;
        ctx.fillStyle = sc('#f4ecdc');
        ctx.beginPath();
        ctx.arc(cx, cy, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#2b2622';
        ctx.lineWidth = 0.05;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.sin(t * (0.3 + k * 0.2)) * 0.3, cy + Math.cos(t * (0.3 + k * 0.2)) * 0.3);
        ctx.stroke();
      }
      text(R, 'WE BUY GOLD', x0 + 13, f + 2.4, 0.3, '#5a4a2a');
      R.xfWorld();
      break;
    case 'fireworks':
      for (const u of [3.3, 17]) {
        ctx.fillStyle = sc('#1d2b4a');
        ctx.fillRect(x0 + u - 0.7, f + 1.9, 1.4, 1.8);
        for (let j = 0; j < 6; j++) {
          ctx.fillStyle = ['#ffd166', '#ff6b8b', '#7fd8ff'][j % 3]!;
          const a = (j / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(x0 + u + Math.cos(a) * 0.4, f + 3.1 + Math.sin(a) * 0.4, 0.07, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 'lab':
      ctx.fillStyle = sc('#2e3b33');
      ctx.fillRect(x0 + 2.6, f + 1.8, 3, 1.6);
      text(R, 'E = mc²', x0 + 4.1, f + 2.9, 0.32, '#f4f4f4', 600);
      text(R, '∂ψ/∂t = ?', x0 + 4.1, f + 2.3, 0.26, '#f4f4f4', 600);
      R.xfWorld();
      break;
    case 'powerhouse':
      for (let k = 0; k < 3; k++) {
        const cx = x0 + 3 + k * 1.1, cy = f + 3.3;
        ctx.fillStyle = sc('#f4ecdc');
        ctx.beginPath();
        ctx.arc(cx, cy, 0.38, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c0392b';
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(2 + Math.sin(t * 3 + k) * 0.6) * 0.3, cy + Math.sin(2 + Math.sin(t * 3 + k) * 0.6) * 0.3);
        ctx.stroke();
      }
      ctx.strokeStyle = sc('#5a554e');
      ctx.lineWidth = 0.22;
      ctx.beginPath();
      ctx.moveTo(x0 + 2, f + 5.5);
      ctx.lineTo(x0 + 16, f + 5.5);
      ctx.moveTo(x0 + 6, f + 5.5);
      ctx.lineTo(x0 + 6, f + 1.9);
      ctx.moveTo(x0 + 9.5, f + 5.5);
      ctx.lineTo(x0 + 9.5, f + 1.9);
      ctx.stroke();
      break;
    default:
      break;
  }
}

/** Finds: glowing items, and wild mushrooms growing where you made them grow. */
export function drawPickups(R: Renderer, g: Game): void {
  const ctx = R.ctx, cam = R.cam, t = R.time;
  if (g.pickups.list.length === 0) return;
  R.xfWorld();
  for (const p of g.pickups.list) {
    if (p.taken || Math.abs(p.x - cam.x) > cam.halfW + 2) continue;
    const bob = Math.sin(t * 3 + p.x) * 0.08;
    const glow = 0.35 + 0.15 * Math.sin(t * 5 + p.x);
    if (p.strain >= 0) {
      // a wild mushroom: grows in, glows, and puffs spores
      const sd = strainDef(p.strain);
      const s = Math.min(1, p.t / 1.2) * 0.42;
      ctx.fillStyle = `rgba(201,242,123,${glow * 0.6})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 0.6, 0, Math.PI * 2);
      ctx.fill();
      drawMiniShroom(ctx, p.strain, p.x, p.y - 0.3, s, sd.cap, sd.capDark, sd.stem);
      continue;
    }
    const y = p.y + bob;
    ctx.fillStyle = `rgba(255,236,140,${glow})`;
    ctx.beginPath();
    ctx.arc(p.x, y, 0.55, 0, Math.PI * 2);
    ctx.fill();
    if (p.item.kind === 'potion') {
      const def = POTIONS[p.item.i]!;
      ctx.fillStyle = def.color;
      ctx.strokeStyle = '#2b2622';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(p.x, y - 0.06, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e8f6fb';
      ctx.fillRect(p.x - 0.07, y + 0.14, 0.14, 0.18);
      ctx.fillStyle = '#8b5e34';
      ctx.fillRect(p.x - 0.08, y + 0.3, 0.16, 0.07);
    } else {
      const it = p.item;
      const icon = it.kind === 'tool' ? TOOLS.find((k) => k.id === it.id)?.icon ?? '?' : it.kind === 'weapon' ? WEAPONS[it.i]?.icon ?? '?' : it.kind === 'key' ? '🔑' : it.kind === 'ammo' ? '📦' : '?';
      text(R, icon, p.x, y, 0.55, '#2b2622', 700);
      R.xfWorld();
    }
  }
}

/** The cell (barred gate), the corridor with the guard's table and the way out. */
function drawPrison(R: Renderer, g: Game): void {
  const ctx = R.ctx, pr = g.prison;
  const x0 = roomX0(PRISON_ROOM), x1 = x0 + ROOM_W, f = g.rooms.floorY(PRISON_ROOM), top = f + ROOM_H;
  R.xfWorld();
  ctx.fillStyle = '#3a3c40';
  ctx.fillRect(x0 - 3, f - 2, ROOM_W + 6, ROOM_H + 5);
  // concrete blocks
  ctx.fillStyle = '#8d9096';
  ctx.fillRect(x0, f - 0.1, ROOM_W, ROOM_H + 0.1);
  ctx.strokeStyle = 'rgba(0,0,0,0.14)';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  for (let y = f + 0.5; y < top; y += 0.5) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
  }
  for (let y = f, r = 0; y < top; y += 0.5, r++) for (let x = x0 + (r % 2) * 0.5; x < x1; x += 1) {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 0.5);
  }
  ctx.stroke();
  // the cell is darker, with a barred window
  ctx.fillStyle = 'rgba(30,30,40,0.25)';
  ctx.fillRect(x0, f - 0.1, GATE_DX, ROOM_H + 0.1);
  ctx.fillStyle = '#bfe6f5';
  ctx.fillRect(x0 + 2.4, f + 4.1, 1.2, 0.9);
  ctx.strokeStyle = '#2b2d31';
  ctx.lineWidth = 0.07;
  ctx.beginPath();
  for (let k = 1; k < 4; k++) {
    ctx.moveTo(x0 + 2.4 + k * 0.3, f + 4.1);
    ctx.lineTo(x0 + 2.4 + k * 0.3, f + 5);
  }
  ctx.stroke();
  // tally marks
  ctx.strokeStyle = 'rgba(40,40,40,0.5)';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  for (let k = 0; k < Math.min(25, 4 + pr.arrests * 3); k++) {
    const tx = x0 + 0.6 + (k % 5) * 0.12 + Math.floor(k / 5) * 0.75;
    if (k % 5 === 4) {
      ctx.moveTo(tx - 0.5, f + 2.6);
      ctx.lineTo(tx + 0.05, f + 2.9);
    } else {
      ctx.moveTo(tx, f + 2.5);
      ctx.lineTo(tx, f + 2.95);
    }
  }
  ctx.stroke();
  text(R, 'POLICE CELLS', x0 + ROOM_W * 0.62, f + 5.35, 0.6, '#2d3a52');
  R.xfWorld();
  // the way out
  const ex = x0 + PRISON_EXIT_DX;
  const here = pr.atExit(g.player.x);
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(ex - 0.65, f - 0.05, 1.3, 2.3);
  ctx.strokeStyle = here ? '#ffe066' : '#1f2937';
  ctx.lineWidth = here ? 0.14 : 0.08;
  ctx.strokeRect(ex - 0.65, f - 0.05, 1.3, 2.3);
  ctx.fillStyle = '#2f9e5a';
  ctx.fillRect(ex - 0.45, f + 2.45, 0.9, 0.35);
  text(R, 'EXIT', ex, f + 2.62, 0.25, '#ffffff');
  R.xfWorld();
  // the guard's table
  ctx.fillStyle = '#8b5e34';
  ctx.fillRect(x0 + KEY_DX - 0.6, f + 0.72, 1.2, 0.13);
  ctx.fillRect(x0 + KEY_DX - 0.55, f, 0.1, 0.72);
  ctx.fillRect(x0 + KEY_DX + 0.45, f, 0.1, 0.72);
  // the key (glints)
  const k = pr.key;
  if (k && k.alive) {
    ctx.fillStyle = 'rgba(255,220,110,' + (0.35 + 0.25 * Math.sin(R.time * 5)).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(k.x, k.y, 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
  // the barred gate
  const gx = x0 + GATE_DX;
  if (!pr.gateOpen) {
    ctx.strokeStyle = '#2b2d31';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    for (let k2 = -1; k2 <= 1; k2++) {
      ctx.moveTo(gx + k2 * 0.04, f);
      ctx.lineTo(gx + k2 * 0.04, top);
    }
    ctx.moveTo(gx - 0.12, f + 1.2);
    ctx.lineTo(gx + 0.12, f + 1.2);
    ctx.moveTo(gx - 0.12, f + 3.4);
    ctx.lineTo(gx + 0.12, f + 3.4);
    ctx.stroke();
    // the lock
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(gx - 0.12, f + 1.0, 0.24, 0.25);
  } else {
    // swung open
    ctx.strokeStyle = '#2b2d31';
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(gx, f);
    ctx.lineTo(gx, top);
    ctx.stroke();
  }
  // the ceiling lamp
  ctx.fillStyle = '#fff2b3';
  ctx.beginPath();
  ctx.arc(x0 + 11, top - 0.5, 0.18, 0, Math.PI * 2);
  ctx.fill();
}

/** A brick sewer tunnel: arches, pipes, a channel of murky water, drips. */
function sewerWalls(R: Renderer, x0: number, f: number, top: number, depth: number, t: number): void {
  const ctx = R.ctx;
  ctx.fillStyle = depth > 0 ? '#3a3d30' : '#4a4d3e';
  ctx.fillRect(x0, f - 0.1, ROOM_W, ROOM_H + 0.1);
  // bricks
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  for (let y = f, r = 0; y < top; y += 0.4, r++) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + ROOM_W, y);
    for (let x = x0 + (r % 2) * 0.4; x < x0 + ROOM_W; x += 0.8) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 0.4);
    }
  }
  ctx.stroke();
  // arches
  ctx.strokeStyle = '#2a2d22';
  ctx.lineWidth = 0.35;
  for (let k = 0; k < 3; k++) {
    const cx = x0 + 3 + k * 6;
    ctx.beginPath();
    ctx.arc(cx, top - 2.2, 2.6, Math.PI, 0);
    ctx.stroke();
  }
  // pipes
  ctx.strokeStyle = '#6a5a3a';
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.moveTo(x0, top - 0.6);
  ctx.lineTo(x0 + ROOM_W, top - 0.6);
  ctx.moveTo(x0 + 5, top - 0.6);
  ctx.lineTo(x0 + 5, f + 2.5);
  ctx.stroke();
  // the green channel along the floor
  ctx.fillStyle = 'rgba(90,120,60,0.55)';
  ctx.fillRect(x0, f - 0.1, ROOM_W, 0.25);
  // drips
  ctx.fillStyle = 'rgba(160,200,140,0.7)';
  for (let k = 0; k < 5; k++) {
    const dx = x0 + 1.5 + hash01(k, 41 + depth) * (ROOM_W - 3);
    const u = (t * 0.7 + hash01(k, 42)) % 1;
    ctx.beginPath();
    ctx.arc(dx, top - 0.7 - u * (ROOM_H - 1), 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A concrete bunker: grey panels, warning stripes, a caged lamp, a blinking light. */
function bunkerWalls(R: Renderer, x0: number, f: number, top: number, depth: number, t: number): void {
  const ctx = R.ctx;
  ctx.fillStyle = depth === 2 ? '#454840' : '#5a5d52';
  ctx.fillRect(x0, f - 0.1, ROOM_W, ROOM_H + 0.1);
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  for (let x = x0 + 2; x < x0 + ROOM_W; x += 2) {
    ctx.moveTo(x, f);
    ctx.lineTo(x, top);
  }
  ctx.stroke();
  // hazard stripes
  for (let x = x0; x < x0 + ROOM_W; x += 0.6) {
    ctx.fillStyle = Math.round((x - x0) / 0.6) % 2 ? '#2b2622' : '#e8b923';
    ctx.fillRect(x, f + 0.9, 0.6, 0.25);
  }
  // caged lamps
  for (const u of [0.3, 0.7]) {
    const lx = x0 + ROOM_W * u;
    ctx.fillStyle = '#fff2b3';
    ctx.beginPath();
    ctx.arc(lx, top - 0.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2b2622';
    ctx.lineWidth = 0.03;
    ctx.stroke();
  }
  // a red light blinking
  if (Math.floor(t * 2) % 2 === 0) {
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(x0 + ROOM_W - 1.2, top - 1.2, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  text(R, 'LEVEL -' + (depth + 1), x0 + ROOM_W * 0.5, f + 5.2, 0.5, '#e8b923');
  R.xfWorld();
}

/** Painted decor of the new places (storey by storey). */
function decor2(R: Renderer, id: BuildingId, storey: number, x0: number, f: number, sc: (c: string) => string): void {
  const ctx = R.ctx, t = R.time;
  switch (id) {
    case 'townhall':
      if (storey === 0) {
        // the founder's portrait and two flags
        ctx.fillStyle = sc('#8a6a1a');
        ctx.fillRect(x0 + 11.6, f + 2.4, 1.6, 2);
        ctx.fillStyle = sc('#d9c79a');
        ctx.fillRect(x0 + 11.75, f + 2.55, 1.3, 1.7);
        ctx.fillStyle = '#6e5a43';
        ctx.beginPath();
        ctx.arc(x0 + 12.4, f + 3.6, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x0 + 12.0, f + 2.6, 0.8, 0.7);
      }
      for (const u of [3, 15.5]) {
        ctx.strokeStyle = '#8a7a5a';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.moveTo(x0 + u, f);
        ctx.lineTo(x0 + u, f + 3.4);
        ctx.stroke();
        ctx.fillStyle = sc('#2b4a7a');
        ctx.beginPath();
        ctx.moveTo(x0 + u, f + 3.3);
        ctx.quadraticCurveTo(x0 + u + 0.5, f + 3.1 + Math.sin(t * 2) * 0.1, x0 + u + 1, f + 3.3);
        ctx.lineTo(x0 + u + 1, f + 2.6);
        ctx.lineTo(x0 + u, f + 2.6);
        ctx.fill();
      }
      break;
    case 'library':
      // painted shelves of books up the walls
      for (let r = 0; r < 3; r++) for (let k = 0; k < 40; k++) {
        const bx = x0 + 0.4 + k * 0.43;
        if (bx > x0 + 16.8) break;
        ctx.fillStyle = sc(['#3b6ea5', '#7a3a8a', '#2e7d32', '#8a5a2a', '#b05a2a'][Math.floor(hash01(k, r) * 5)]!);
        ctx.fillRect(bx, f + 2.6 + r * 1.1, 0.3, 0.75 + hash01(k, r + 9) * 0.2);
      }
      ctx.fillStyle = sc('#5a3a22');
      for (let r = 0; r < 3; r++) ctx.fillRect(x0 + 0.2, f + 2.5 + r * 1.1, ROOM_W - 0.4, 0.1);
      break;
    case 'arcade': {
      // neon stripes, a disco ball
      const cols = ['#ff4fa3', '#4fc3f7', '#ffd166'];
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = cols[(k + Math.floor(t * 2)) % 3]!;
        ctx.fillRect(x0, f + 4.6 + k * 0.25, ROOM_W, 0.08);
      }
      ctx.fillStyle = '#c0c8d0';
      ctx.beginPath();
      ctx.arc(x0 + 9, f + 5.6, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let k = 0; k < 6; k++) ctx.fillRect(x0 + 8.75 + hash01(k, Math.floor(t * 4)) * 0.4, f + 5.35 + hash01(k + 3, Math.floor(t * 4)) * 0.4, 0.08, 0.08);
      break;
    }
    case 'haunted': {
      // cobwebs in the corners, a crooked portrait whose eyes follow you
      ctx.strokeStyle = 'rgba(230,230,240,0.5)';
      ctx.lineWidth = 0.03;
      for (const [cx, dir] of [[x0, 1], [x0 + ROOM_W, -1]] as const) {
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          ctx.moveTo(cx, f + ROOM_H);
          ctx.lineTo(cx + dir * 1.6 * Math.cos((k * Math.PI) / 8), f + ROOM_H - 1.6 * Math.sin((k * Math.PI) / 8));
        }
        for (let r = 1; r <= 3; r++) {
          ctx.moveTo(cx + dir * 0.5 * r, f + ROOM_H);
          ctx.quadraticCurveTo(cx + dir * 0.4 * r, f + ROOM_H - 0.4 * r, cx, f + ROOM_H - 0.5 * r);
        }
        ctx.stroke();
      }
      if (storey === 0) {
        ctx.save();
        ctx.translate(x0 + 8, f + 3.6);
        ctx.rotate(0.08);
        ctx.fillStyle = '#3a2a1a';
        ctx.fillRect(-0.7, -0.9, 1.4, 1.8);
        ctx.fillStyle = '#6a6070';
        ctx.fillRect(-0.55, -0.75, 1.1, 1.5);
        const look = Math.max(-0.08, Math.min(0.08, (R.cam.x - (x0 + 8)) * 0.02));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-0.25, 0.15, 0.18, 0.1);
        ctx.fillRect(0.07, 0.15, 0.18, 0.1);
        ctx.fillStyle = '#000';
        ctx.fillRect(-0.19 + look, 0.16, 0.06, 0.08);
        ctx.fillRect(0.13 + look, 0.16, 0.06, 0.08);
        ctx.restore();
      }
      break;
    }
    case 'lighthouse':
      // portholes, a life ring, and up top the light turning
      ctx.fillStyle = '#9fd3ea';
      for (const u of [0.3, 0.7]) {
        ctx.beginPath();
        ctx.arc(x0 + ROOM_W * u, f + 3.4, 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#7a8a9a';
        ctx.lineWidth = 0.12;
        ctx.stroke();
      }
      if (storey === 0) {
        ctx.strokeStyle = '#e53935';
        ctx.lineWidth = 0.18;
        ctx.beginPath();
        ctx.arc(x0 + 15.5, f + 3, 0.45, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (storey === 2) {
        const a = t * 1.5;
        ctx.fillStyle = 'rgba(255,240,170,0.18)';
        ctx.beginPath();
        ctx.moveTo(x0 + 8, f + 1.6);
        ctx.lineTo(x0 + 8 + Math.cos(a) * 9, f + 1.6 + Math.sin(a) * 2 + 1);
        ctx.lineTo(x0 + 8 + Math.cos(a) * 9, f + 1.6 + Math.sin(a) * 2 - 1);
        ctx.closePath();
        ctx.fill();
      }
      break;
  }
}
