/**
 * Material textures and light sprites, made once (small procedural canvases turned into patterns):
 * they are laid over the flat colours (in the object's own frame, so they turn with it) to get
 * rid of the "flat vector" look: wood grain, stone speckle, brushed metal, plastic sheen, foliage,
 * brick / plaster for the buildings, asphalt grain. Plus soft glow sprites for lights and fires.
 */
import { hash01 } from '../core/rng';

export type TexName = 'wood' | 'stone' | 'metal' | 'plastic' | 'leaves' | 'brick' | 'plaster' | 'grain' | 'hay' | 'rock';

const SIZE = 64;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paint(name: TexName, x: CanvasRenderingContext2D): void {
  const r = (i: number, k: number) => hash01(i, k + name.length * 31);
  x.clearRect(0, 0, SIZE, SIZE);
  switch (name) {
    case 'wood':
      // grain lines and a knot
      for (let i = 0; i < 14; i++) {
        x.strokeStyle = i % 3 ? 'rgba(60,30,10,0.35)' : 'rgba(255,230,190,0.25)';
        x.lineWidth = 0.6 + r(i, 1) * 1.2;
        x.beginPath();
        const y0 = (i / 14) * SIZE + r(i, 2) * 3;
        x.moveTo(0, y0);
        x.bezierCurveTo(SIZE * 0.3, y0 + (r(i, 3) - 0.5) * 6, SIZE * 0.7, y0 + (r(i, 4) - 0.5) * 6, SIZE, y0);
        x.stroke();
      }
      x.strokeStyle = 'rgba(60,30,10,0.45)';
      x.beginPath();
      x.ellipse(40, 30, 5, 2.5, 0, 0, Math.PI * 2);
      x.stroke();
      break;
    case 'stone':
    case 'rock':
      for (let i = 0; i < 160; i++) {
        x.fillStyle = r(i, 5) < 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.16)';
        x.fillRect(r(i, 6) * SIZE, r(i, 7) * SIZE, 1 + r(i, 8) * 2.5, 1 + r(i, 9) * 2.5);
      }
      if (name === 'rock') {
        x.strokeStyle = 'rgba(0,0,0,0.25)';
        x.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          x.beginPath();
          x.moveTo(r(i, 10) * SIZE, r(i, 11) * SIZE);
          x.lineTo(r(i, 12) * SIZE, r(i, 13) * SIZE);
          x.stroke();
        }
      }
      break;
    case 'metal':
      // brushed streaks and a sheen
      for (let i = 0; i < 40; i++) {
        x.strokeStyle = r(i, 14) < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)';
        x.lineWidth = 0.5;
        const y = r(i, 15) * SIZE;
        x.beginPath();
        x.moveTo(0, y);
        x.lineTo(SIZE, y + (r(i, 16) - 0.5) * 2);
        x.stroke();
      }
      break;
    case 'plastic': {
      const g = x.createLinearGradient(0, 0, SIZE, SIZE);
      g.addColorStop(0, 'rgba(255,255,255,0.28)');
      g.addColorStop(0.5, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.18)');
      x.fillStyle = g;
      x.fillRect(0, 0, SIZE, SIZE);
      break;
    }
    case 'leaves':
      for (let i = 0; i < 70; i++) {
        x.fillStyle = r(i, 17) < 0.5 ? 'rgba(20,60,10,0.35)' : 'rgba(200,255,160,0.22)';
        x.beginPath();
        x.ellipse(r(i, 18) * SIZE, r(i, 19) * SIZE, 2 + r(i, 20) * 3, 1 + r(i, 21) * 2, r(i, 22) * 3, 0, Math.PI * 2);
        x.fill();
      }
      break;
    case 'hay':
      for (let i = 0; i < 50; i++) {
        x.strokeStyle = r(i, 23) < 0.5 ? 'rgba(120,90,10,0.35)' : 'rgba(255,240,170,0.3)';
        x.lineWidth = 0.8;
        const px = r(i, 24) * SIZE, py = r(i, 25) * SIZE, a = (r(i, 26) - 0.5) * 0.8;
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px + Math.cos(a) * 10, py + Math.sin(a) * 10);
        x.stroke();
      }
      break;
    case 'brick':
      x.strokeStyle = 'rgba(0,0,0,0.16)';
      x.lineWidth = 1;
      for (let row = 0; row < 8; row++) {
        const y = row * 8;
        x.beginPath();
        x.moveTo(0, y);
        x.lineTo(SIZE, y);
        x.stroke();
        for (let k = 0; k < 4; k++) {
          const bx = k * 16 + (row % 2) * 8;
          x.beginPath();
          x.moveTo(bx, y);
          x.lineTo(bx, y + 8);
          x.stroke();
          x.fillStyle = hash01(row, k) < 0.3 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
          x.fillRect(bx + 1, y + 1, 14, 6);
        }
      }
      break;
    case 'plaster':
      for (let i = 0; i < 120; i++) {
        x.fillStyle = r(i, 27) < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.08)';
        x.fillRect(r(i, 28) * SIZE, r(i, 29) * SIZE, 2 + r(i, 30) * 3, 2 + r(i, 31) * 3);
      }
      // a few rain streaks
      x.strokeStyle = 'rgba(0,0,0,0.06)';
      for (let i = 0; i < 5; i++) {
        const px = r(i, 32) * SIZE;
        x.beginPath();
        x.moveTo(px, 0);
        x.lineTo(px + 1, SIZE);
        x.stroke();
      }
      break;
    case 'grain':
      for (let i = 0; i < 220; i++) {
        x.fillStyle = r(i, 33) < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.1)';
        x.fillRect(r(i, 34) * SIZE, r(i, 35) * SIZE, 1, 1);
      }
      break;
  }
}

export class Textures {
  private pats = new Map<string, CanvasPattern | null>();
  /** soft glow sprites (warm light, fire) */
  readonly glowWarm: HTMLCanvasElement;
  readonly glowFire: HTMLCanvasElement;
  readonly shadow: HTMLCanvasElement;

  constructor(private ctx: CanvasRenderingContext2D) {
    this.glowWarm = this.glow('255,226,150');
    this.glowFire = this.glow('255,140,50');
    // a soft contact shadow
    this.shadow = canvas(64, 32);
    const s = this.shadow.getContext('2d')!;
    const g = s.createRadialGradient(32, 16, 2, 32, 16, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    s.fillStyle = g;
    s.setTransform(1, 0, 0, 0.5, 0, 8);
    s.fillRect(0, 0, 64, 64);
  }

  private glow(rgb: string): HTMLCanvasElement {
    const c = canvas(128, 128);
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, `rgba(${rgb},0.9)`);
    g.addColorStop(0.35, `rgba(${rgb},0.35)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return c;
  }

  /**
   * A pattern of this texture whose tiles are `metres` wide in the current world units (the
   * pattern is cached per (name, size); patterns follow the drawing transform).
   */
  pattern(name: TexName, metres: number): CanvasPattern | null {
    const key = name + metres;
    let p = this.pats.get(key);
    if (p !== undefined) return p;
    const c = canvas(SIZE, SIZE);
    paint(name, c.getContext('2d')!);
    p = this.ctx.createPattern(c, 'repeat');
    if (p && typeof p.setTransform === 'function' && typeof DOMMatrix !== 'undefined') {
      const k = metres / SIZE;
      p.setTransform(new DOMMatrix([k, 0, 0, -k, 0, 0]));
    }
    this.pats.set(key, p);
    return p;
  }
}

/** Which texture a material gets. */
export function texFor(mat: string): TexName | null {
  switch (mat) {
    case 'wood': case 'rotwood': case 'charcoal': return 'wood';
    case 'stone': return 'stone';
    case 'metal': case 'carbody': case 'castiron': return 'metal';
    case 'plastic': case 'porcelain': case 'glass': case 'ice': case 'rubber': return 'plastic';
    case 'leaves': case 'fruit': return 'leaves';
    case 'hay': case 'amadou': case 'husk': return 'hay';
    default: return null;
  }
}
