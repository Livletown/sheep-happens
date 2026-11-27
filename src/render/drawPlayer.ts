import type { Game } from '../game';
import type { Renderer } from './renderer';
import { Player } from '../entities/player';

/** The player: a stubby demolition worker in an orange jumpsuit with goggles. */
export function drawPlayer(R: Renderer, g: Game, t: number): void {
  const ctx = R.ctx;
  const p = g.player;
  const f = p.facing;
  const sq = p.squash; // +: squashed, -: stretched
  const sx = 1 + sq * 0.5, sy = 1 - sq * 0.5;
  const feetY = p.y - Player.HALF - Player.RADIUS;
  // body transform: origin at feet, upright
  R.xfBody(p.x, feetY, 0);
  ctx.scale(sx, sy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const run = Math.abs(p.vx) > 0.5 && p.grounded;
  const ph = p.runPhase * 3;
  const legA = run ? Math.sin(ph) * 0.18 : 0;
  const air = !p.grounded;
  // legs
  ctx.strokeStyle = '#2b2622';
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(-0.1, 0.45);
  ctx.lineTo(-0.1 + legA + (air ? -0.08 : 0), 0.05 + (air ? 0.08 : 0));
  ctx.moveTo(0.1, 0.45);
  ctx.lineTo(0.1 - legA + (air ? 0.1 : 0), 0.05 + (air ? 0.15 : 0));
  ctx.stroke();
  ctx.strokeStyle = '#d35400';
  ctx.lineWidth = 0.12;
  ctx.stroke();
  // boots
  ctx.fillStyle = '#3b3330';
  for (const [bx, by] of [[-0.1 + legA + (air ? -0.08 : 0), 0.05 + (air ? 0.08 : 0)], [0.1 - legA + (air ? 0.1 : 0), 0.05 + (air ? 0.15 : 0)]] as const) {
    ctx.beginPath();
    ctx.ellipse(bx + f * 0.05, by - 0.02, 0.12, 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // torso
  ctx.fillStyle = '#f07a1a';
  ctx.strokeStyle = '#2b2622';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.3, 0.42);
  ctx.lineTo(0.3, 0.42);
  ctx.lineTo(0.28, 1.05);
  ctx.quadraticCurveTo(0, 1.15, -0.28, 1.05);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // reflective stripe
  ctx.fillStyle = '#ffe066';
  ctx.fillRect(-0.29, 0.68, 0.58, 0.07);
  // head
  const hy = 1.32 + (run ? Math.abs(Math.sin(ph)) * 0.03 : 0);
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(0, hy, 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // hard hat
  ctx.fillStyle = '#ffd400';
  ctx.beginPath();
  ctx.arc(0, hy + 0.06, 0.27, Math.PI * 0.02, Math.PI * 0.98);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-0.32 + f * 0.04, hy + 0.04, 0.64, 0.06);
  // goggles
  ctx.fillStyle = '#2b2622';
  ctx.fillRect(-0.26, hy - 0.05, 0.52, 0.06);
  ctx.fillStyle = '#9be7ff';
  ctx.beginPath();
  ctx.arc(f * 0.12, hy - 0.02, 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // grin
  ctx.strokeStyle = '#2b2622';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.arc(f * 0.1, hy - 0.12, 0.06, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();

  // arm + tool
  const shX = f * 0.18, shY = 0.95;
  let armA: number; // angle of arm direction (world, radians)
  if (g.swing.active) {
    const target = Math.atan2(g.swing.dy, g.swing.dx);
    const u = Math.min(1, g.swing.t / 0.1);
    const start = target + f * 1.9;
    const e = 1 - Math.pow(1 - u, 3);
    armA = start + (target - start) * e;
  } else if (g.aimActive) {
    armA = Math.atan2(g.aimY, g.aimX);
  } else if (g.grab) {
    const tb = g.grab.body.translation();
    armA = Math.atan2(tb.y - p.y, tb.x - p.x);
  } else {
    armA = f > 0 ? -1.1 + (run ? Math.sin(ph) * 0.3 : 0) : Math.PI + 1.1 - (run ? Math.sin(ph) * 0.3 : 0);
    if (p.throwAnim > 0) armA = f > 0 ? 0.4 : Math.PI - 0.4;
  }
  const ax = Math.cos(armA), ay = Math.sin(armA);
  const hx = shX + ax * 0.42, hyy = shY + ay * 0.42;
  ctx.strokeStyle = '#2b2622';
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(shX, shY);
  ctx.lineTo(hx, hyy);
  ctx.stroke();
  ctx.strokeStyle = '#f07a1a';
  ctx.lineWidth = 0.09;
  ctx.stroke();
  if (g.tool === 'hammer') {
    const len = 0.95;
    const ex = hx + ax * len, ey = hyy + ay * len;
    ctx.strokeStyle = '#7a4a26';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(hx - ax * 0.1, hyy - ay * 0.1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // head perpendicular
    const nx = -ay, ny = ax;
    ctx.fillStyle = '#6f7b86';
    ctx.strokeStyle = '#2b2622';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(ex + nx * 0.28 - ax * 0.12, ey + ny * 0.28 - ay * 0.12);
    ctx.lineTo(ex + nx * 0.28 + ax * 0.14, ey + ny * 0.28 + ay * 0.14);
    ctx.lineTo(ex - nx * 0.28 + ax * 0.14, ey - ny * 0.28 + ay * 0.14);
    ctx.lineTo(ex - nx * 0.28 - ax * 0.12, ey - ny * 0.28 - ay * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (g.swing.active && g.swing.t < 0.16) {
      // motion smear
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 0.12;
      const target = Math.atan2(g.swing.dy, g.swing.dx);
      ctx.beginPath();
      ctx.arc(shX, shY, 1.35, Math.min(armA, target + f * 1.9), Math.max(armA, target + f * 1.9));
      ctx.stroke();
    }
  } else if (g.tool === 'bomb' && !g.aimActive && g.cooldown <= 0) {
    ctx.fillStyle = '#2b2b33';
    ctx.beginPath();
    ctx.arc(hx, hyy, 0.13, 0, Math.PI * 2);
    ctx.fill();
  } else if (g.tool === 'potion' && g.cooldown <= 0) {
    ctx.fillStyle = '#9be7ff';
    ctx.beginPath();
    ctx.arc(hx, hyy, 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (g.tool === 'hand') {
    ctx.fillStyle = g.grab ? 'rgba(200,170,255,0.8)' : 'rgba(200,170,255,0.35)';
    ctx.beginPath();
    ctx.arc(hx, hyy, 0.12 + (g.grab ? 0.04 * Math.sin(t * 12) : 0), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'butt';
  R.xfWorld();
  if (p.burning) {
    R.flame(p.x, p.y + 0.95, 0.16, 0.45 + 0.15 * Math.sin(t * 17), 7);
  }
}
