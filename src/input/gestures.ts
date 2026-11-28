/** Pure gesture/zone mapping for the landscape touch layout (CSS pixels). */
export type Zone = 'joystick' | 'jump' | 'action' | 'door';

export interface Layout {
  w: number;
  h: number;
  jumpX: number;
  jumpY: number;
  jumpR: number;
  joyR: number;
  /** the door button (shown only at a door), left of the jump button */
  doorX: number;
  doorY: number;
  doorR: number;
}

export function computeLayout(w: number, h: number): Layout {
  const jumpR = Math.max(34, Math.min(h * 0.13, 64));
  const jumpX = w - jumpR * 1.45, jumpY = h - jumpR * 1.45;
  const doorR = jumpR * 0.85;
  return {
    w, h,
    jumpR,
    jumpX,
    jumpY,
    joyR: Math.max(40, Math.min(h * 0.16, 80)),
    doorR,
    doorX: jumpX - jumpR - doorR * 1.5,
    doorY: jumpY - jumpR * 0.35,
  };
}

/** The joystick lives in the bottom-left corner only: left third of the width, below this height. */
export const JOY_TOP = 0.7;

/**
 * Which zone a pointer starting at (x,y) belongs to. The top bar is DOM and never reaches here.
 * The joystick is only the bottom-left corner, so the wizard (centred, a bit below the middle)
 * can hit, shoot and slash things on his left as easily as on his right.
 */
export function zoneAt(L: Layout, x: number, y: number, door = false): Zone {
  if (x < L.w / 3 && y > L.h * JOY_TOP) return 'joystick';
  if (door) {
    const ex = x - L.doorX, ey = y - L.doorY;
    if (ex * ex + ey * ey <= (L.doorR * 1.25) ** 2) return 'door';
  }
  const dx = x - L.jumpX, dy = y - L.jumpY;
  // generous hit area: 1.35x the drawn radius, plus the whole corner box behind it
  if (dx * dx + dy * dy <= (L.jumpR * 1.35) ** 2) return 'jump';
  if (x > L.jumpX && y > L.jumpY) return 'jump';
  return 'action';
}

/** Horizontal joystick axis in [-1,1] with a dead-zone. */
export function joystickAxis(baseX: number, x: number, radius: number, dead = 0.18): number {
  let a = (x - baseX) / radius;
  if (a > 1) a = 1;
  if (a < -1) a = -1;
  const m = Math.abs(a);
  if (m < dead) return 0;
  return Math.sign(a) * ((m - dead) / (1 - dead));
}

/** A press in the action area counts as a tap if it stayed short and still. */
export function isTap(dxPx: number, dyPx: number, durationS: number): boolean {
  return Math.hypot(dxPx, dyPx) < 14 && durationS < 0.35;
}
