import type { CreatureType } from '../entities/types';

export interface PartDef {
  role: 'torso' | 'head' | 'leg' | 'arm';
  shape: 'box' | 'ball';
  w: number;
  h: number;
  r: number;
  /** centre relative to torso centre (standing pose, facing +x) */
  x: number;
  y: number;
  /** joint anchor in torso-local coordinates (ignored for torso) */
  ax: number;
  ay: number;
  lim: number; // symmetric joint limit (rad)
  side: number;
}

export interface CreatureDef {
  type: CreatureType;
  hp: number;
  speed: number;
  fleeSpeed: number;
  flock: boolean;
  parts: PartDef[];
  colors: { body: string; dark: string; head: string; legs: string; accent: string };
  puff: 'wool' | 'feathers' | 'confetti' | 'smoke';
  voice: 'waaah' | 'bleat' | 'cluck' | 'moo' | 'hey';
  weight: number; // spawn weight (0: never spawned at random)
}

const torso = (shape: 'box' | 'ball', w: number, h: number, r = 0): PartDef => ({ role: 'torso', shape, w, h, r, x: 0, y: 0, ax: 0, ay: 0, lim: 0, side: 0 });
const head = (shape: 'box' | 'ball', w: number, h: number, r: number, x: number, y: number, ax: number, ay: number): PartDef => ({ role: 'head', shape, w, h, r, x, y, ax, ay, lim: 0.45, side: 0 });
function worker(type: CreatureType, hp: number, speed: number, colors: CreatureDef['colors']): CreatureDef {
  return {
    type, hp, speed, fleeSpeed: 4.2, flock: false, weight: 0,
    parts: [
      { role: 'torso', shape: 'box', w: 0.48, h: 0.74, r: 0, x: 0, y: 0, ax: 0, ay: 0, lim: 0, side: 0 },
      { role: 'head', shape: 'ball', w: 0, h: 0, r: 0.24, x: 0, y: 0.61, ax: 0, ay: 0.37, lim: 0.45, side: 0 },
      { role: 'leg', shape: 'box', w: 0.16, h: 0.56, r: 0, x: -0.1, y: -0.65, ax: -0.1, ay: -0.37, lim: 0.7, side: -1 },
      { role: 'leg', shape: 'box', w: 0.16, h: 0.56, r: 0, x: 0.1, y: -0.65, ax: 0.1, ay: -0.37, lim: 0.7, side: 1 },
      { role: 'arm', shape: 'box', w: 0.12, h: 0.46, r: 0, x: -0.28, y: 0.07, ax: -0.28, ay: 0.3, lim: 2.6, side: -1 },
      { role: 'arm', shape: 'box', w: 0.12, h: 0.46, r: 0, x: 0.28, y: 0.07, ax: 0.28, ay: 0.3, lim: 2.6, side: 1 },
    ],
    colors, puff: 'confetti', voice: 'waaah',
  };
}
const limb = (role: 'leg' | 'arm', w: number, h: number, ax: number, ay: number, side: number, lim: number): PartDef => ({ role, shape: 'box', w, h, r: 0, x: ax, y: ay - h / 2, ax, ay, lim, side });

export const CREATURES: Record<CreatureType, CreatureDef> = {
  villager: {
    type: 'villager', hp: 80, speed: 1.7, fleeSpeed: 4.2, flock: false, weight: 2,
    parts: [
      torso('box', 0.46, 0.72),
      head('ball', 0, 0, 0.24, 0, 0.6, 0, 0.36),
      limb('leg', 0.15, 0.55, -0.1, -0.36, -1, 0.7),
      limb('leg', 0.15, 0.55, 0.1, -0.36, 1, 0.7),
      limb('arm', 0.12, 0.46, -0.27, 0.3, -1, 2.6),
      limb('arm', 0.12, 0.46, 0.27, 0.3, 1, 2.6),
    ],
    colors: { body: '#3f7fd1', dark: '#24507f', head: '#f2c9a0', legs: '#4a3b2f', accent: '#d9462f' },
    puff: 'confetti', voice: 'waaah',
  },
  sheep: {
    type: 'sheep', hp: 60, speed: 1.3, fleeSpeed: 3.8, flock: true, weight: 4,
    parts: [
      torso('box', 1.0, 0.55),
      head('ball', 0, 0, 0.2, 0.62, 0.2, 0.45, 0.12),
      limb('leg', 0.13, 0.42, -0.32, -0.25, -1, 0.65),
      limb('leg', 0.13, 0.42, 0.32, -0.25, 1, 0.65),
    ],
    colors: { body: '#f6f3ea', dark: '#cfc9b8', head: '#2e2a28', legs: '#2e2a28', accent: '#f4a6b3' },
    puff: 'wool', voice: 'bleat',
  },
  chicken: {
    type: 'chicken', hp: 35, speed: 1.9, fleeSpeed: 4.6, flock: false, weight: 3,
    parts: [
      torso('ball', 0, 0, 0.27),
      head('ball', 0, 0, 0.14, 0.24, 0.33, 0.14, 0.2),
      limb('leg', 0.06, 0.3, -0.06, -0.2, -1, 0.7),
      limb('leg', 0.06, 0.3, 0.06, -0.2, 1, 0.7),
    ],
    colors: { body: '#fbfbf6', dark: '#d8d6cc', head: '#fbfbf6', legs: '#f0a32b', accent: '#e23b2e' },
    puff: 'feathers', voice: 'cluck',
  },
  cow: {
    type: 'cow', hp: 140, speed: 1.0, fleeSpeed: 3.2, flock: false, weight: 2,
    parts: [
      torso('box', 1.6, 0.78),
      head('box', 0.5, 0.42, 0, 0.98, 0.32, 0.72, 0.2),
      limb('leg', 0.2, 0.6, -0.55, -0.36, -1, 0.6),
      limb('leg', 0.2, 0.6, 0.55, -0.36, 1, 0.6),
    ],
    colors: { body: '#f7f4ee', dark: '#2b2622', head: '#f7f4ee', legs: '#f7f4ee', accent: '#f2a7ad' },
    puff: 'smoke', voice: 'moo',
  },
  police: {
    type: 'police', hp: 120, speed: 2.5, fleeSpeed: 4.8, flock: false, weight: 0,
    parts: [
      torso('box', 0.48, 0.74),
      head('ball', 0, 0, 0.24, 0, 0.61, 0, 0.37),
      limb('leg', 0.16, 0.56, -0.1, -0.37, -1, 0.7),
      limb('leg', 0.16, 0.56, 0.1, -0.37, 1, 0.7),
      limb('arm', 0.12, 0.46, -0.28, 0.3, -1, 2.6),
      limb('arm', 0.12, 0.46, 0.28, 0.3, 1, 2.6),
    ],
    colors: { body: '#1f3f8f', dark: '#14285c', head: '#e9bd94', legs: '#1b2a4a', accent: '#f2c230' },
    puff: 'confetti', voice: 'hey',
  },
  // the town's workers (they come out of their own buildings, see entities/workers.ts)
  firefighter: worker('firefighter', 160, 2.6, { body: '#c62828', dark: '#7f1d1d', head: '#f0c9a2', legs: '#2b2622', accent: '#ffd166' }),
  exterminator: worker('exterminator', 110, 2.2, { body: '#e8e4d0', dark: '#9a9480', head: '#f2c9a0', legs: '#5a5f66', accent: '#4caf50' }),
  builder: worker('builder', 150, 2.0, { body: '#ff8f00', dark: '#5a4030', head: '#e9bd94', legs: '#3b4a6a', accent: '#ffd600' }),
  undertaker: worker('undertaker', 90, 1.6, { body: '#202024', dark: '#0e0e10', head: '#e6d8c8', legs: '#1a1a1e', accent: '#202024' }),
};

/** Is it a person (drawn and treated as a human)? */
export function isHuman(t: CreatureType): boolean {
  return t === 'villager' || t === 'police' || t === 'firefighter' || t === 'exterminator' || t === 'builder' || t === 'undertaker';
}
export function isWorker(t: CreatureType): boolean {
  return t === 'firefighter' || t === 'exterminator' || t === 'builder' || t === 'undertaker';
}

export const CREATURE_TYPES = Object.keys(CREATURES) as CreatureType[];
/** Types that wander in on their own (police only come when you are wanted). */
export const CIVILIAN_TYPES = CREATURE_TYPES.filter((t) => CREATURES[t].weight > 0);
