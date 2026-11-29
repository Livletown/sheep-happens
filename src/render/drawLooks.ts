/**
 * Furniture that looks like what it is: a chair is a chair, a vial a vial. Each room object gets a
 * `look` (rooms.ts inferLook, from its size and material) and is drawn here in its own frame
 * (y up, metres), with its material colour (so fire / rot tints still show).
 */
import type { Obj } from '../entities/types';
import type { Renderer } from './renderer';

const OUT = '#2b2622';

export function drawLook(R: Renderer, o: Obj, s: number): boolean {
  const ctx = R.ctx;
  const p = o.poly;
  // a rectangle's half sizes
  const hw = Math.abs(p[0]!) * s, hh = Math.abs(p[1]!) * s;
  const body = o.fill, line = o.stroke;
  ctx.save();
  ctx.lineWidth = 0.035;
  ctx.strokeStyle = line;
  ctx.lineJoin = 'round';
  const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = true): void => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (stroke) ctx.strokeRect(x, y, w, h);
  };
  let ok = true;
  switch (o.look) {
    case 'chair': {
      // seat, back, legs
      rect(-hw, -0.02, hw * 2, 0.07, body);
      rect(hw - 0.07, -0.02, 0.07, hh + 0.02, body);
      rect(-hw + 0.03, -hh, 0.05, hh - 0.02, body);
      rect(hw - 0.08, -hh, 0.05, hh - 0.02, body);
      break;
    }
    case 'table':
    case 'counter': {
      rect(-hw, hh - 0.1, hw * 2, 0.1, body);
      if (o.look === 'counter') {
        rect(-hw + 0.05, -hh, hw * 2 - 0.1, hh * 2 - 0.1, body);
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        for (let x = -hw + 0.4; x < hw - 0.2; x += 0.6) {
          ctx.moveTo(x, -hh + 0.1);
          ctx.lineTo(x, hh - 0.2);
        }
        ctx.stroke();
      } else {
        rect(-hw + 0.06, -hh, 0.07, hh * 2 - 0.1, body);
        rect(hw - 0.13, -hh, 0.07, hh * 2 - 0.1, body);
        rect(-hw + 0.06, hh - 0.25, hw * 2 - 0.12, 0.05, body, false);
      }
      break;
    }
    case 'bed': {
      rect(-hw, -hh, hw * 2, hh * 1.1, body);
      rect(-hw + 0.05, -hh * 0.1, hw * 2 - 0.1, hh * 0.7, '#f4efe6');
      rect(-hw + 0.1, hh * 0.25, hw * 0.6, hh * 0.45, '#ffffff');
      rect(-hw + hw * 0.7, -hh * 0.1, hw * 1.25, hh * 0.75, '#6b8fc7');
      rect(-hw, -hh, 0.08, hh * 2, body);
      break;
    }
    case 'wardrobe': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      ctx.beginPath();
      ctx.moveTo(0, -hh + 0.1);
      ctx.lineTo(0, hh - 0.1);
      ctx.stroke();
      ctx.fillStyle = '#e8c35a';
      ctx.fillRect(-0.08, 0, 0.04, 0.12);
      ctx.fillRect(0.04, 0, 0.04, 0.12);
      rect(-hw - 0.04, hh - 0.08, hw * 2 + 0.08, 0.08, body);
      break;
    }
    case 'bookcase': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      const cols = ['#3b6ea5', '#7a3a8a', '#2e7d32', '#b05a2a', '#c9a227'];
      const rows = 4;
      for (let r = 0; r < rows; r++) {
        const y0 = -hh + 0.06 + (r * (hh * 2 - 0.1)) / rows, rh = (hh * 2 - 0.1) / rows;
        rect(-hw + 0.05, y0, hw * 2 - 0.1, 0.04, line, false);
        for (let x = -hw + 0.08, k = 0; x < hw - 0.12; x += 0.11, k++) {
          ctx.fillStyle = cols[(k + r * 2 + o.id) % cols.length]!;
          ctx.fillRect(x, y0 + 0.05, 0.08, rh * (0.6 + ((k * 7 + r) % 3) * 0.12));
        }
      }
      break;
    }
    case 'shelf': {
      rect(-hw, hh - 0.08, hw * 2, 0.08, body);
      rect(-hw, -0.04, hw * 2, 0.08, body);
      rect(-hw, -hh, hw * 2, 0.08, body);
      rect(-hw, -hh, 0.06, hh * 2, body);
      rect(hw - 0.06, -hh, 0.06, hh * 2, body);
      break;
    }
    case 'vial':
    case 'jar': {
      const neck = o.look === 'vial' ? hw * 0.35 : hw * 0.7;
      ctx.fillStyle = 'rgba(190,232,242,0.55)';
      ctx.beginPath();
      if (o.look === 'vial') {
        ctx.moveTo(-neck, hh);
        ctx.lineTo(-neck, hh * 0.1);
        ctx.lineTo(-hw, -hh * 0.5);
        ctx.quadraticCurveTo(-hw, -hh, 0, -hh);
        ctx.quadraticCurveTo(hw, -hh, hw, -hh * 0.5);
        ctx.lineTo(neck, hh * 0.1);
        ctx.lineTo(neck, hh);
      } else {
        ctx.moveTo(-neck, hh);
        ctx.lineTo(-hw, hh * 0.6);
        ctx.lineTo(-hw, -hh);
        ctx.lineTo(hw, -hh);
        ctx.lineTo(hw, hh * 0.6);
        ctx.lineTo(neck, hh);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5d9fb3';
      ctx.stroke();
      // what is inside (the potion it spills)
      const liquid = o.payload === 2 ? '#6cd43a' : o.payload === 4 ? '#7fd8ff' : o.payload === 3 ? '#2f8fe8' : o.payload === 5 ? '#ffd400' : o.payload === 1 ? '#a0522d' : o.payload === 0 ? '#ff6a1f' : '#c97fd6';
      ctx.fillStyle = liquid;
      ctx.beginPath();
      ctx.ellipse(0, -hh * 0.45, hw * 0.75, hh * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      rect(-neck - 0.01, hh - 0.06, neck * 2 + 0.02, 0.07, '#8b5e34', false);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillRect(-hw * 0.6, -hh * 0.6, 0.025, hh * 0.8);
      break;
    }
    case 'tv': {
      rect(-hw, -hh, hw * 2, hh * 2, '#1d1d22');
      rect(-hw + 0.06, -hh + 0.06, hw * 2 - 0.12, hh * 2 - 0.16, '#4a6a8a', false);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(-hw + 0.1, hh * 0.2, hw * 0.6, 0.05);
      break;
    }
    case 'mirror': {
      ctx.fillStyle = '#8b5e34';
      ctx.beginPath();
      ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cfe6ef';
      ctx.beginPath();
      ctx.ellipse(0, 0, hw * 0.82, hh * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(-hw * 0.3, hh * 0.4);
      ctx.lineTo(hw * 0.1, hh * 0.65);
      ctx.stroke();
      break;
    }
    case 'locker': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      for (let y = hh - 0.25; y > hh - 0.6; y -= 0.1) rect(-hw * 0.6, y, hw * 1.2, 0.03, line, false);
      ctx.fillStyle = '#cfd8dc';
      ctx.fillRect(hw * 0.5, 0, 0.05, 0.18);
      break;
    }
    case 'cabinet': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      for (let k = 0; k < 3; k++) {
        const y = -hh + 0.05 + k * ((hh * 2 - 0.1) / 3);
        ctx.strokeRect(-hw + 0.05, y, hw * 2 - 0.1, (hh * 2 - 0.1) / 3 - 0.04);
        ctx.fillStyle = '#cfd8dc';
        ctx.fillRect(-0.08, y + (hh * 2 - 0.1) / 6 - 0.03, 0.16, 0.04);
      }
      break;
    }
    case 'safe': {
      rect(-hw, -hh, hw * 2, hh * 2, '#4a5560');
      rect(-hw + 0.07, -hh + 0.07, hw * 2 - 0.14, hh * 2 - 0.14, '#5f6b77');
      ctx.fillStyle = '#c9a227';
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(hw, hh) * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * Math.min(hw, hh) * 0.3, Math.sin(a) * Math.min(hw, hh) * 0.3);
      }
      ctx.stroke();
      break;
    }
    case 'machine': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      rect(-hw * 0.7, -hh * 0.2, hw * 1.4, hh * 0.8, '#2b2f36');
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = ['#ff3b30', '#ffd166', '#4caf50'][k]!;
        ctx.beginPath();
        ctx.arc(-hw * 0.5 + k * hw * 0.5, hh * 0.75, 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      for (let y = -hh + 0.1; y < -hh * 0.3; y += 0.1) {
        ctx.moveTo(-hw * 0.8, y);
        ctx.lineTo(hw * 0.8, y);
      }
      ctx.stroke();
      break;
    }
    case 'workbench': {
      rect(-hw, hh - 0.12, hw * 2, 0.12, body);
      rect(-hw + 0.08, -hh, 0.1, hh * 2 - 0.12, body);
      rect(hw - 0.18, -hh, 0.1, hh * 2 - 0.12, body);
      rect(-hw + 0.08, -hh * 0.4, hw * 2 - 0.16, 0.06, body, false);
      break;
    }
    case 'pedestal': {
      rect(-hw, -hh, hw * 2, 0.12, body);
      rect(-hw * 0.7, -hh + 0.12, hw * 1.4, hh * 2 - 0.24, body);
      rect(-hw, hh - 0.12, hw * 2, 0.12, body);
      break;
    }
    case 'bust': {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, -hh);
      ctx.quadraticCurveTo(hw * 0.8, -hh * 0.1, hw * 0.35, 0);
      ctx.arc(0, hh * 0.35, hw * 0.45, -0.3, Math.PI + 0.3, false);
      ctx.quadraticCurveTo(-hw * 0.8, -hh * 0.1, -hw, -hh);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'fireplace': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      rect(-hw * 0.6, -hh, hw * 1.2, hh * 1.1, '#1d1714');
      rect(-hw - 0.08, hh * 0.1, hw * 2 + 0.16, 0.1, body);
      ctx.fillStyle = 'rgba(255,120,40,0.7)';
      ctx.fillRect(-hw * 0.4, -hh + 0.05, hw * 0.8, 0.12);
      break;
    }
    case 'sofa': {
      rect(-hw, -hh, hw * 2, hh * 1.2, '#8a3a4a');
      rect(-hw, -hh, 0.25, hh * 2, '#7a2a3a');
      rect(hw - 0.25, -hh, 0.25, hh * 2, '#7a2a3a');
      rect(-hw + 0.25, -hh * 0.1, hw * 2 - 0.5, hh * 0.5, '#a54a5a');
      rect(-hw + 0.3, hh * 0.35, hw * 2 - 0.6, hh * 0.65, '#953f50');
      break;
    }
    case 'sack': {
      ctx.fillStyle = '#d8c39a';
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, -hh);
      ctx.quadraticCurveTo(hw * 1.1, hh * 0.3, hw * 0.4, hh * 0.85);
      ctx.lineTo(-hw * 0.4, hh * 0.85);
      ctx.quadraticCurveTo(-hw * 1.1, hh * 0.3, -hw, -hh);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8b5e34';
      ctx.fillRect(-hw * 0.4, hh * 0.7, hw * 0.8, 0.05);
      break;
    }
    case 'bread': {
      ctx.fillStyle = '#c98b4f';
      ctx.beginPath();
      ctx.ellipse(0, -hh * 0.1, hw, hh * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#8a5a2a';
      ctx.beginPath();
      for (let k = -1; k <= 1; k++) {
        ctx.moveTo(k * hw * 0.45 - 0.05, hh * 0.3);
        ctx.lineTo(k * hw * 0.45 + 0.05, -hh * 0.1);
      }
      ctx.stroke();
      break;
    }
    case 'cup': {
      rect(-hw * 0.8, -hh, hw * 1.6, hh * 1.8, '#f4f4f0');
      ctx.beginPath();
      ctx.arc(hw * 0.8, 0, hh * 0.45, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      rect(-hw * 0.7, hh * 0.55, hw * 1.4, 0.03, '#6b3a22', false);
      break;
    }
    case 'pot': {
      ctx.fillStyle = '#b5651d';
      ctx.beginPath();
      ctx.moveTo(-hw, hh);
      ctx.lineTo(hw, hh);
      ctx.lineTo(hw * 0.75, -hh);
      ctx.lineTo(-hw * 0.75, -hh);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'coil': {
      rect(-hw * 0.6, -hh, hw * 1.2, hh * 2, '#8a9aa8');
      ctx.strokeStyle = '#c87533';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      for (let y = -hh + 0.2; y < hh - 0.1; y += 0.12) {
        ctx.moveTo(-hw * 0.7, y);
        ctx.lineTo(hw * 0.7, y + 0.05);
      }
      ctx.stroke();
      break;
    }
    case 'lens': {
      ctx.fillStyle = 'rgba(200,240,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9a227';
      ctx.lineWidth = 0.08;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.03;
      for (let k = 1; k < 4; k++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, (hw * k) / 4, (hh * k) / 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'console': {
      rect(-hw, -hh, hw * 2, hh * 2, body);
      rect(-hw + 0.1, hh * 0.2, hw * 2 - 0.2, hh * 0.6, '#0b1a0b');
      ctx.fillStyle = '#7CFC00';
      for (let k = 0; k < 8; k++) ctx.fillRect(-hw + 0.2 + k * ((hw * 2 - 0.4) / 8), hh * 0.35, 0.06, 0.04);
      break;
    }
    default:
      ok = false;
  }
  ctx.restore();
  return ok;
}
