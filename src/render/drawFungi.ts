/**
 * Mérule (dry rot, Serpula lacrymans) as it really looks: grey-white mycelium strands creeping
 * out over the surface, then flat, irregular fruiting bodies (rust-brown, honeycomb-wrinkled
 * middle with a broad white cottony margin) that "weep" little droplets, and rusty spore dust
 * around them. Drawn in the current transform (y up); deterministic from `seed` (no allocation).
 */
import { hash01 } from '../core/rng';

const MARGIN = '#f2eee6', MARGIN_EDGE = '#d9d3c6', FLESH = '#c47a35', CORE = '#9a4f1c', RIDGE = '#6e3510', STRAND = 'rgba(225,222,214,0.85)';

/** An irregular blob path (10 vertices) around (x, y). */
function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number, squash: number): void {
  ctx.beginPath();
  for (let k = 0; k <= 10; k++) {
    const a = ((k % 10) / 10) * Math.PI * 2;
    const rr = r * (0.78 + 0.34 * hash01(seed, k % 10));
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * squash;
    if (k === 0) ctx.moveTo(px, py);
    else {
      const am = ((k - 0.5) / 10) * Math.PI * 2, rm = r * (0.85 + 0.3 * hash01(seed, k + 20));
      ctx.quadraticCurveTo(x + Math.cos(am) * rm * 1.05, y + Math.sin(am) * rm * squash * 1.05, px, py);
    }
  }
  ctx.closePath();
}

/**
 * One mérule patch of radius r at (x, y). `growth` 0..1: below ~0.35 only the creeping mycelium,
 * then the fruiting body spreads and darkens.
 */
export function drawMerule(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number, growth: number): void {
  // mycelium strands creeping out (branching)
  ctx.strokeStyle = STRAND;
  ctx.lineWidth = Math.max(0.008, r * 0.06);
  ctx.beginPath();
  const n = 5;
  for (let k = 0; k < n; k++) {
    const a = hash01(seed, k + 40) * Math.PI * 2, len = r * (1.2 + 1.2 * hash01(seed, k + 41)) * Math.min(1, 0.4 + growth);
    let px = x, py = y;
    ctx.moveTo(px, py);
    for (let j = 1; j <= 3; j++) {
      const aj = a + (hash01(seed, k * 5 + j) - 0.5) * 0.9;
      px += Math.cos(aj) * len / 3;
      py += Math.sin(aj) * len / 3 * 0.7;
      ctx.lineTo(px, py);
      if (j === 2) {
        // a side branch
        ctx.lineTo(px + Math.cos(aj + 0.9) * len * 0.2, py + Math.sin(aj + 0.9) * len * 0.14);
        ctx.moveTo(px, py);
      }
    }
  }
  ctx.stroke();
  // cottony mycelium sheet
  ctx.fillStyle = 'rgba(240,236,228,0.55)';
  blob(ctx, x, y, r * 1.05, seed + 3, 0.75);
  ctx.fill();
  if (growth < 0.35) return;
  const g = Math.min(1, (growth - 0.35) / 0.65);
  // the fruiting body: white margin, ochre-to-rust flesh, dark wrinkled core
  ctx.fillStyle = MARGIN;
  blob(ctx, x, y, r * (0.7 + 0.35 * g), seed, 0.72);
  ctx.fill();
  ctx.strokeStyle = MARGIN_EDGE;
  ctx.lineWidth = Math.max(0.006, r * 0.04);
  ctx.stroke();
  ctx.fillStyle = FLESH;
  blob(ctx, x, y - r * 0.03, r * (0.5 + 0.3 * g), seed + 7, 0.68);
  ctx.fill();
  ctx.fillStyle = CORE;
  blob(ctx, x + r * 0.05, y - r * 0.05, r * (0.25 + 0.22 * g), seed + 11, 0.65);
  ctx.fill();
  // honeycomb wrinkles (pore ridges)
  ctx.strokeStyle = RIDGE;
  ctx.lineWidth = Math.max(0.005, r * 0.035);
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = hash01(seed, k + 60) * Math.PI * 2, d = r * 0.35 * hash01(seed, k + 61);
    const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d * 0.65, w = r * (0.12 + 0.1 * hash01(seed, k + 62));
    ctx.moveTo(cx - w, cy);
    ctx.quadraticCurveTo(cx - w * 0.3, cy + w * 0.8, cx, cy);
    ctx.quadraticCurveTo(cx + w * 0.3, cy - w * 0.8, cx + w, cy);
  }
  ctx.stroke();
  // "lacrymans": it weeps droplets along its lower edge
  if (g > 0.4) {
    ctx.fillStyle = 'rgba(200,230,245,0.9)';
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.arc(x + (hash01(seed, k + 80) - 0.5) * r, y - r * 0.55, Math.max(0.01, r * 0.08), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // rusty spore dust around
  ctx.fillStyle = 'rgba(140,70,25,0.6)';
  for (let k = 0; k < 4; k++) {
    const a = hash01(seed, k + 90) * Math.PI * 2, d = r * (1 + 0.5 * hash01(seed, k + 91));
    ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, r * 0.06, r * 0.06);
  }
}
