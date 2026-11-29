import type { Game } from '../game';
import type { Renderer } from './renderer';
import { Player, RESPAWN_T } from '../entities/player';
import { potionFor, weaponDef } from '../data/tools';
import { strainDef } from '../data/fungi';
import { drawMiniShroom } from './drawGround';
import { drawFakeVillager } from './drawCreature';

const ROBE = '#7a5634', ROBE_DARK = '#5a3c22', PATCH = '#8f6a3f', PATCH2 = '#6b7a3a';
const SKIN = '#f0c9a2', BEARD = '#d9d4c8', BEARD_DARK = '#a9a293', HAT = '#6e5a43', HAT_DARK = '#4d3e2d';
const OUT = '#2b2622';

/**
 * The player: a scruffy old woodland wizard. Patched brown robe, wild grey beard with twigs in it,
 * a crumpled floppy hat with a mushroom and a bird's nest on top, a gnarled staff crowned with
 * glowing mushrooms in the back hand, and whatever tool he is using in the front hand.
 */
export function drawPlayer(R: Renderer, g: Game, t: number): void {
  const ctx = R.ctx;
  const p = g.player;
  drawTraps(R, g);
  if (g.stealth.bin) {
    // two eyes peeking out from under the lid
    const b = g.stealth.bin;
    if (Math.sin(t * 0.9) > -0.3) {
      R.xfBody(b.x, b.y, b.angle);
      ctx.fillStyle = '#fffbe8';
      for (const k of [-0.09, 0.09]) {
        ctx.beginPath();
        ctx.arc(k, 0.36, 0.055, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1b1b1b';
      for (const k of [-0.09, 0.09]) {
        ctx.beginPath();
        ctx.arc(k + Math.sin(t * 1.7) * 0.02, 0.35, 0.025, 0, Math.PI * 2);
        ctx.fill();
      }
      R.xfWorld();
    }
    return;
  }
  if (g.vehicle.driving) return;
  const disguised = g.stealth.disguised;
  if (disguised && !p.dead) {
    // in a villager's clothes he looks exactly like one
    if (g.stealth.invisibleT > 0) ctx.globalAlpha = 0.14;
    drawFakeVillager(R, p.x, p.y - Player.HALF - Player.RADIUS, p.facing, p.runPhase * 3, Math.abs(p.vx) > 0.5 && p.grounded, t);
    ctx.globalAlpha = 1;
    return;
  }
  const f = p.facing;
  const sq = p.squash; // +: squashed, -: stretched
  const sx = 1 + sq * 0.5, sy = 1 - sq * 0.5;
  const feetY = p.y - Player.HALF - Player.RADIUS;
  if (p.dead) {
    // keeled over: draw around the capsule centre with its rotation
    R.xfBody(p.x, p.y, p.body.rotation());
    ctx.translate(0, -(Player.HALF + Player.RADIUS));
    const k = 1 - p.deadT / RESPAWN_T; // 0 -> 1 while lying there
    if (p.deathKind === 'acid') ctx.scale(1 + k * 0.3, Math.max(0.15, 1 - k * 0.85)); // melting down
    ctx.filter = p.deathKind === 'fire' || p.deathKind === 'elec' ? 'brightness(0.28) saturate(0.4)' : p.deathKind === 'acid' ? 'sepia(1) hue-rotate(45deg) saturate(2.5)' : p.deathKind === 'frozen' ? 'saturate(0.3) brightness(1.35)' : 'none';
  } else {
    R.xfBody(p.x, feetY, 0);
    if (p.hurtFlash > 0.25) ctx.filter = 'sepia(1) saturate(5) hue-rotate(-40deg)';
    if (p.graceT > 0 && Math.floor(p.graceT * 10) % 2 === 0) ctx.globalAlpha = 0.45;
    // invisible: only a shimmer
    if (g.stealth.invisibleT > 0) ctx.globalAlpha = g.stealth.invisibleT < 3 && Math.floor(g.stealth.invisibleT * 6) % 2 === 0 ? 0.4 : 0.14;
    // a villager's clothes: dull colours (and a cap instead of the hat)
    else if (disguised && ctx.filter === 'none') ctx.filter = 'saturate(0.25) brightness(0.95) hue-rotate(160deg)';
  }
  ctx.scale(sx, sy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const run = Math.abs(p.vx) > 0.5 && p.grounded;
  const ph = p.runPhase * 3;
  const air = !p.grounded;
  const sway = run ? Math.sin(ph) * 0.06 : Math.sin(t * 1.5) * 0.01;
  const lean = Math.max(-0.12, Math.min(0.12, p.vx * 0.012));

  // ---- staff (behind the body, back hand)
  const stX = -f * 0.26 + lean * 0.5, stBot = 0.02, stTop = 1.75;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(stX, stBot);
  ctx.quadraticCurveTo(stX - f * 0.06, 0.9, stX + f * 0.03, stTop);
  ctx.stroke();
  ctx.strokeStyle = '#8b5e34';
  ctx.lineWidth = 0.055;
  ctx.stroke();
  // knots
  ctx.fillStyle = '#5d3b1e';
  ctx.beginPath();
  ctx.arc(stX - f * 0.035, 0.7, 0.025, 0, Math.PI * 2);
  ctx.arc(stX - f * 0.02, 1.25, 0.022, 0, Math.PI * 2);
  ctx.fill();
  // glowing mushroom crown (brighter while telekinesis holds something)
  const glow = g.grab ? 0.55 + 0.2 * Math.sin(t * 12) : 0.22 + 0.08 * Math.sin(t * 2.3);
  ctx.fillStyle = `rgba(190,255,170,${glow})`;
  ctx.beginPath();
  ctx.arc(stX + f * 0.03, stTop + 0.12, 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
  drawMiniShroom(ctx, 3, stX + f * 0.03 - 0.07, stTop - 0.02, 0.11, '#d9a326', '#8a5f12', '#f3e2b0');
  drawMiniShroom(ctx, 0, stX + f * 0.03 + 0.08, stTop + 0.02, 0.09, '#c9f27b', '#6b8a2a', '#fffbe8');
  ctx.lineCap = 'round';

  // ---- feet peeking out under the robe
  const legA = run ? Math.sin(ph) * 0.16 : 0;
  ctx.fillStyle = '#5a4030';
  for (const k of [-1, 1]) {
    const fx = k * 0.1 + (k > 0 ? -legA : legA) + (air ? k * 0.05 : 0);
    const fy = 0.04 + (air ? 0.06 : run ? Math.max(0, Math.sin(ph + (k > 0 ? Math.PI : 0))) * 0.06 : 0);
    ctx.beginPath();
    ctx.ellipse(fx + f * 0.06, fy, 0.11, 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- robe (long, flared, swaying hem)
  const hem = 0.1;
  ctx.fillStyle = ROBE;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.22 + lean, 1.12);
  ctx.lineTo(0.22 + lean, 1.12);
  ctx.quadraticCurveTo(0.3 + lean * 0.5, 0.6, 0.38 + sway, hem);
  // ragged hem
  for (let i = 1; i <= 5; i++) {
    const u = i / 5;
    const hx = 0.38 + sway - u * 0.76;
    ctx.lineTo(hx + 0.04, hem + (i % 2 ? 0.05 : -0.01));
  }
  ctx.quadraticCurveTo(-0.3 + lean * 0.5, 0.6, -0.22 + lean, 1.12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // patches
  ctx.fillStyle = PATCH;
  ctx.strokeStyle = ROBE_DARK;
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.rect(-f * 0.18 + lean, 0.32, 0.13, 0.12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = PATCH2;
  ctx.beginPath();
  ctx.rect(f * 0.08 + lean, 0.2, 0.1, 0.09);
  ctx.fill();
  ctx.stroke();
  // stitches
  ctx.strokeStyle = '#d9c79a';
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    ctx.moveTo(-f * 0.18 + lean + 0.02 + i * 0.04, 0.3);
    ctx.lineTo(-f * 0.18 + lean + 0.03 + i * 0.04, 0.34);
  }
  ctx.stroke();
  // rope belt + pouch with a mushroom poking out
  ctx.strokeStyle = '#c9a66b';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.24 + lean, 0.72);
  ctx.quadraticCurveTo(lean, 0.68, 0.24 + lean, 0.72);
  ctx.moveTo(f * 0.05 + lean, 0.7);
  ctx.lineTo(f * 0.09 + lean + sway * 0.5, 0.5);
  ctx.stroke();
  ctx.fillStyle = '#8a6a3e';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  ctx.ellipse(-f * 0.2 + lean, 0.6, 0.08, 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineCap = 'butt';
  drawMiniShroom(ctx, 0, -f * 0.2 + lean, 0.66, 0.06, '#e2453c', '#7d1f19', '#f4e6d2');
  ctx.lineCap = 'round';

  // ---- head
  const hy = 1.33 + (run ? Math.abs(Math.sin(ph)) * 0.025 : 0);
  const hx = lean * 1.2;
  ctx.fillStyle = SKIN;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.arc(hx, hy, 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // big round nose
  ctx.fillStyle = '#e8a989';
  ctx.beginPath();
  ctx.arc(hx + f * 0.2, hy - 0.02, 0.065, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.025;
  ctx.stroke();
  // eyes under bushy brows
  const blink = Math.floor(t * 0.7) % 5 === 0 && (t * 0.7) % 1 < 0.08;
  ctx.fillStyle = '#1d1b1a';
  if (!blink) {
    ctx.beginPath();
    ctx.arc(hx + f * 0.1, hy + 0.05, 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = BEARD;
  ctx.strokeStyle = BEARD_DARK;
  ctx.lineWidth = 0.015;
  ctx.beginPath();
  ctx.ellipse(hx + f * 0.09, hy + 0.11, 0.1, 0.035, f * -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // wild beard, swinging a little with the hat
  const bs = p.hatSwing * 0.15 + sway * 0.5;
  ctx.fillStyle = BEARD;
  ctx.strokeStyle = BEARD_DARK;
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  ctx.moveTo(hx - f * 0.1, hy - 0.02);
  ctx.quadraticCurveTo(hx - f * 0.16, hy - 0.3, hx - f * 0.02 + bs, hy - 0.62);
  ctx.lineTo(hx + f * 0.04 + bs, hy - 0.48);
  ctx.lineTo(hx + f * 0.08 + bs, hy - 0.58);
  ctx.quadraticCurveTo(hx + f * 0.22, hy - 0.25, hx + f * 0.2, hy - 0.06);
  ctx.quadraticCurveTo(hx + f * 0.06, hy - 0.12, hx - f * 0.1, hy - 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // moustache + a twig and a leaf stuck in the beard
  ctx.beginPath();
  ctx.ellipse(hx + f * 0.13, hy - 0.08, 0.09, 0.04, f * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = 0.018;
  ctx.beginPath();
  ctx.moveTo(hx - f * 0.02 + bs * 0.5, hy - 0.3);
  ctx.lineTo(hx + f * 0.1 + bs * 0.5, hy - 0.38);
  ctx.stroke();
  ctx.fillStyle = '#7fae3a';
  ctx.beginPath();
  ctx.ellipse(hx + f * 0.11 + bs * 0.5, hy - 0.38, 0.035, 0.017, f * 0.6, 0, Math.PI * 2);
  ctx.fill();

  // ---- floppy crumpled hat
  const hs = p.hatSwing;
  const bx = hx, by = hy + 0.13;
  {
  ctx.fillStyle = p.golden ? '#e8b923' : HAT;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.04;
  // brim (wide, droopy)
  ctx.beginPath();
  ctx.ellipse(bx, by, 0.42, 0.08, f * -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // crown: tall cone that bends back and flops with motion
  const tipX = bx - f * 0.34 + hs * 0.4, tipY = by + 0.62 - Math.abs(hs) * 0.12;
  ctx.beginPath();
  ctx.moveTo(bx - 0.22, by + 0.02);
  ctx.quadraticCurveTo(bx - 0.14, by + 0.42, bx - f * 0.05 + hs * 0.15, by + 0.5);
  ctx.quadraticCurveTo(tipX + f * 0.08, tipY + 0.02, tipX, tipY - 0.1);
  ctx.quadraticCurveTo(bx + f * 0.1 + hs * 0.1, by + 0.42, bx + 0.22, by + 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // band + patch on the hat
  ctx.fillStyle = p.golden ? '#b8860b' : HAT_DARK;
  ctx.fillRect(bx - 0.21, by + 0.02, 0.42, 0.06);
  ctx.fillStyle = PATCH2;
  ctx.fillRect(bx + f * 0.02, by + 0.14, 0.08, 0.07);
  // a mushroom growing out of the brim
  ctx.lineCap = 'butt';
  drawMiniShroom(ctx, 0, bx + f * 0.3, by + 0.03, 0.08, '#b8611c', '#7a3a10', '#fff4e2');
  // the bird's nest on the bent tip, with its bird (if home)
  ctx.fillStyle = '#8a6a3e';
  ctx.strokeStyle = '#5a4030';
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.ellipse(bx - f * 0.08 + hs * 0.2, by + 0.48, 0.13, 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(bx - f * 0.08 + hs * 0.2 - 0.13 + i * 0.07, by + 0.47);
    ctx.lineTo(bx - f * 0.08 + hs * 0.2 - 0.1 + i * 0.07, by + 0.52);
  }
  ctx.stroke();
  ctx.lineCap = 'round';
  if (p.birdAway <= 0) drawBird(ctx, bx - f * 0.08 + hs * 0.2, by + 0.56, f, t, false);
  }

  // ---- tool arm
  const shX = f * 0.16 + lean, shY = 1.02;
  const w = g.weapons;
  let armA: number;
  if (g.swing.active) {
    const target = Math.atan2(g.swing.dy, g.swing.dx);
    const u = Math.min(1, g.swing.t / 0.1);
    const start = target + f * 1.9;
    const e = 1 - Math.pow(1 - u, 3);
    armA = start + (target - start) * e;
  } else if (g.tool === 'weapon' && g.slashAnim.t < 0.2 && weaponDef(w.weapon).kind === 'melee') {
    const target = Math.atan2(g.slashAnim.dy, g.slashAnim.dx);
    const u = Math.min(1, g.slashAnim.t / 0.12);
    armA = target + f * 1.2 - f * 2.2 * (1 - Math.pow(1 - u, 3));
  } else if (g.tool === 'weapon' && w.down) {
    armA = Math.atan2(w.dirY, w.dirX);
  } else if (g.aimActive) {
    armA = Math.atan2(g.aimY, g.aimX);
  } else if (g.grab) {
    const tb = g.grab.body.translation();
    armA = Math.atan2(tb.y - p.y, tb.x - p.x);
  } else {
    armA = f > 0 ? -1.1 + (run ? Math.sin(ph) * 0.3 : 0) : Math.PI + 1.1 - (run ? Math.sin(ph) * 0.3 : 0);
    if (p.throwAnim > 0) armA = f > 0 ? 0.4 : Math.PI - 0.4;
    if (g.tool === 'weapon') armA = f > 0 ? -0.5 : Math.PI + 0.5;
  }
  const ax = Math.cos(armA), ay = Math.sin(armA);
  const hX = shX + ax * 0.42, hY = shY + ay * 0.42;
  // wide sleeve
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.17;
  ctx.beginPath();
  ctx.moveTo(shX, shY);
  ctx.lineTo(shX + ax * 0.36, shY + ay * 0.36);
  ctx.stroke();
  ctx.strokeStyle = ROBE;
  ctx.lineWidth = 0.12;
  ctx.stroke();
  ctx.fillStyle = SKIN;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.arc(hX, hY, 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (!p.dead) drawTool(R, g, hX, hY, ax, ay, f, t, shX, shY, armA);
  ctx.lineCap = 'butt';
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  R.xfWorld();
  if (p.dead && p.deathKind === 'frozen') {
    // a block of ice around him
    ctx.save();
    R.xfBody(p.x, p.y, p.body.rotation());
    ctx.fillStyle = 'rgba(205,238,255,0.55)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.rect(-0.55, -0.85, 1.1, 2.1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    R.xfWorld();
  }
  // the bird while it is away (flapping in the sky)
  if (p.birdAway > 0) drawBird(ctx, p.birdX, p.birdY, p.birdAway > 1.6 ? -f : f, t, true);
  if (p.burning) R.flame(p.x - f * 0.1, p.y + 1.05, 0.18, 0.5 + 0.15 * Math.sin(t * 17), 7);
  if (!p.dead && p.hp < 99.5) {
    // health: only shown while hurt
    const w = 0.9, bx = p.x - w / 2, by = p.y + 1.55;
    ctx.fillStyle = 'rgba(30,20,18,0.7)';
    ctx.fillRect(bx - 0.03, by - 0.03, w + 0.06, 0.16);
    ctx.fillStyle = p.hp > 50 ? '#7bd650' : p.hp > 25 ? '#ffc93c' : '#ff4d3d';
    ctx.fillRect(bx, by, (w * Math.max(0, p.hp)) / 100, 0.1);
  }
  if (p.toolLock > 0 && !p.dead) {
    // dazed: little stars circling the hat
    ctx.fillStyle = '#ffe066';
    for (let i = 0; i < 3; i++) {
      const a = t * 6 + i * 2.1;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * 0.4, p.y + 1.25 + Math.sin(a) * 0.12, 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (p.shockT > 0) {
    ctx.strokeStyle = '#9fe8ff';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      let x = p.x - 0.4, y = p.y + (k - 1) * 0.35;
      ctx.moveTo(x, y);
      for (let i = 0; i < 5; i++) {
        x += 0.16;
        y += (Math.sin(t * 90 + i * 3 + k) > 0 ? 1 : -1) * 0.1;
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
}

function drawTool(R: Renderer, g: Game, hx: number, hyy: number, ax: number, ay: number, f: number, t: number, shX: number, shY: number, armA: number): void {
  const ctx = R.ctx;
  const nx = -ay, ny = ax;
  if (g.tool === 'hammer') {
    const len = 1.0;
    const ex = hx + ax * len, ey = hyy + ay * len;
    ctx.strokeStyle = '#7a4a26';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(hx - ax * 0.1, hyy - ay * 0.1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.fillStyle = '#6f7b86';
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(ex + nx * 0.36 - ax * 0.17, ey + ny * 0.36 - ay * 0.17);
    ctx.lineTo(ex + nx * 0.36 + ax * 0.19, ey + ny * 0.36 + ay * 0.19);
    ctx.lineTo(ex - nx * 0.36 + ax * 0.19, ey - ny * 0.36 + ay * 0.19);
    ctx.lineTo(ex - nx * 0.36 - ax * 0.17, ey - ny * 0.36 - ay * 0.17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (g.swing.active && g.swing.t < 0.16) {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 0.12;
      const target = Math.atan2(g.swing.dy, g.swing.dx);
      ctx.beginPath();
      ctx.arc(shX, shY, 1.35, Math.min(armA, target + f * 1.9), Math.max(armA, target + f * 1.9));
      ctx.stroke();
    }
    return;
  }
  if (g.tool === 'bomb') {
    if (g.aimActive || g.cooldown > 0) return;
    ctx.fillStyle = '#2b2b33';
    ctx.beginPath();
    ctx.arc(hx, hyy, 0.13, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (g.tool === 'potion' || g.tool === 'spore') {
    if (g.cooldown > 0) return;
    const def = potionFor(g.potion);
    ctx.fillStyle = def.color;
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.arc(hx, hyy + 0.04, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9b6a3c';
    ctx.fillRect(hx - 0.03, hyy + 0.13, 0.06, 0.05);
    if (def.fungal) {
      ctx.lineCap = 'butt';
      const sd = strainDef(def.strain);
      drawMiniShroom(ctx, def.strain, hx, hyy - 0.01, 0.05, sd.cap, sd.capDark, sd.stem);
      ctx.lineCap = 'round';
    }
    return;
  }
  if (g.tool === 'hand') {
    ctx.fillStyle = g.grab ? 'rgba(200,255,170,0.8)' : 'rgba(200,255,170,0.35)';
    ctx.beginPath();
    ctx.arc(hx, hyy, 0.12 + (g.grab ? 0.04 * Math.sin(t * 12) : 0), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // weapons
  const w = weaponDef(g.weapons.weapon);
  const dir = Math.atan2(ay, ax);
  const flip = Math.cos(dir) < 0 ? -1 : 1; // keep guns upright
  ctx.save();
  ctx.translate(hx, hyy);
  ctx.rotate(dir);
  ctx.scale(1, flip);
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.025;
  if (w.id === 'sword') {
    ctx.fillStyle = '#d9dee4';
    ctx.beginPath();
    ctx.moveTo(0.08, 0.035);
    ctx.lineTo(1.05, 0.02);
    ctx.lineTo(1.15, 0);
    ctx.lineTo(1.05, -0.02);
    ctx.lineTo(0.08, -0.035);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.moveTo(0.12, 0.008);
    ctx.lineTo(1.0, 0.004);
    ctx.stroke();
    ctx.fillStyle = '#c9a03a';
    ctx.fillRect(0.04, -0.12, 0.05, 0.24);
    ctx.fillStyle = '#5a3c22';
    ctx.fillRect(-0.12, -0.03, 0.16, 0.06);
  } else if (w.id === 'pistol') {
    ctx.fillStyle = '#3a3f47';
    ctx.fillRect(0, 0.0, 0.34, 0.09);
    ctx.strokeRect(0, 0.0, 0.34, 0.09);
    ctx.fillStyle = '#5a4030';
    ctx.fillRect(-0.01, -0.13, 0.08, 0.14);
  } else if (w.id === 'ak47') {
    ctx.fillStyle = '#8b5e34';
    ctx.fillRect(-0.32, -0.03, 0.3, 0.1);
    ctx.fillStyle = '#3a3f47';
    ctx.fillRect(-0.02, 0, 0.55, 0.08);
    ctx.strokeRect(-0.02, 0, 0.55, 0.08);
    ctx.fillRect(0.5, 0.02, 0.28, 0.035);
    ctx.fillStyle = '#2b2b33';
    ctx.beginPath();
    ctx.moveTo(0.12, 0);
    ctx.quadraticCurveTo(0.14, -0.18, 0.24, -0.22);
    ctx.lineTo(0.3, -0.18);
    ctx.quadraticCurveTo(0.22, -0.12, 0.22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8b5e34';
    ctx.fillRect(0.32, 0.01, 0.16, 0.06);
  } else if (w.id === 'rocket') {
    ctx.fillStyle = '#5f6b3a';
    ctx.fillRect(-0.45, 0.02, 1.2, 0.16);
    ctx.strokeRect(-0.45, 0.02, 1.2, 0.16);
    ctx.fillStyle = '#2b2b33';
    ctx.fillRect(0.7, 0.0, 0.08, 0.2);
    ctx.fillRect(-0.5, 0.0, 0.07, 0.2);
    ctx.fillRect(0.05, -0.1, 0.07, 0.12);
    if (g.weapons.cd <= 0) {
      ctx.fillStyle = '#d6423a';
      ctx.beginPath();
      ctx.moveTo(0.78, 0.04);
      ctx.lineTo(0.9, 0.1);
      ctx.lineTo(0.78, 0.16);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // laser pistol: chunky sci-fi, pink glow
    ctx.fillStyle = '#e8ecf2';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0.32, 0.02);
    ctx.lineTo(0.36, 0.07);
    ctx.lineTo(0.32, 0.12);
    ctx.lineTo(0, 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff5ad9';
    ctx.fillRect(0.06, 0.04, 0.18, 0.04);
    ctx.fillStyle = '#9aa3b0';
    ctx.fillRect(0.0, -0.12, 0.07, 0.13);
  }
  if (g.weapons.flashT > 0 && (w.kind === 'hitscan')) {
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    const mx = w.id === 'ak47' ? 0.8 : 0.36;
    ctx.moveTo(mx, 0.04);
    ctx.lineTo(mx + 0.25, 0.12);
    ctx.lineTo(mx + 0.12, 0.04);
    ctx.lineTo(mx + 0.25, -0.04);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** The little bird that lives on the hat (flies off when things get loud). */
function drawBird(ctx: CanvasRenderingContext2D, x: number, y: number, f: number, t: number, flying: boolean): void {
  ctx.fillStyle = '#7a8ca3';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.015;
  ctx.beginPath();
  ctx.ellipse(x, y, 0.08, 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e07a3a';
  ctx.beginPath();
  ctx.ellipse(x + f * 0.02, y - 0.015, 0.045, 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a8ca3';
  ctx.beginPath();
  ctx.arc(x + f * 0.07, y + 0.04, 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e8b33a';
  ctx.beginPath();
  ctx.moveTo(x + f * 0.1, y + 0.045);
  ctx.lineTo(x + f * 0.15, y + 0.035);
  ctx.lineTo(x + f * 0.1, y + 0.025);
  ctx.fill();
  ctx.fillStyle = '#1d1b1a';
  ctx.fillRect(x + f * 0.075, y + 0.05, 0.012, 0.012);
  // wing (flaps when flying)
  const flap = flying ? Math.sin(t * 30) * 0.08 : 0;
  ctx.fillStyle = '#5d6e85';
  ctx.beginPath();
  ctx.moveTo(x - f * 0.02, y + 0.01);
  ctx.lineTo(x - f * 0.1, y + 0.03 + flap * 1.5);
  ctx.lineTo(x - f * 0.07, y - 0.02);
  ctx.closePath();
  ctx.fill();
  if (!flying && Math.floor(t * 0.5) % 4 === 0 && (t * 0.5) % 1 < 0.2) {
    // tweet
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.moveTo(x + f * 0.16, y + 0.08);
    ctx.lineTo(x + f * 0.22, y + 0.12);
    ctx.stroke();
  }
}

/** Bear traps laid by the police (open jaws; snapped shut once sprung). */
function drawTraps(R: Renderer, g: Game): void {
  const ctx = R.ctx;
  for (const tr of [...g.prison.traps, ...g.traps.bears]) {
    const y = g.terrain.groundAt(tr.x);
    ctx.strokeStyle = '#3b3b3b';
    ctx.fillStyle = '#6b6b6b';
    ctx.lineWidth = 0.05;
    ctx.fillRect(tr.x - 0.32, y, 0.64, 0.05);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const x = tr.x - 0.28 + k * 0.11;
      if (tr.armed) {
        ctx.moveTo(x, y + 0.05);
        ctx.lineTo(x + 0.05, y + 0.2);
      } else {
        ctx.moveTo(x, y + 0.05);
        ctx.lineTo(tr.x, y + 0.32);
      }
    }
    ctx.stroke();
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(tr.x - 0.05, y + 0.02, 0.1, 0.06);
  }
}
