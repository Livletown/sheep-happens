/**
 * Room dressing: what fills the free floor of a room once its own furniture (data/buildings.ts)
 * is in place, so no room looks empty. Each building (and each kind of upper storey) has a theme;
 * a theme is a kit of things, some of which can stand on a table. Adding props = editing a table.
 * `kind` reuses a scattered thing of entities/sections.ts (bins, gas cylinders, ducks...).
 */
import type { MaterialId } from './materials';
import type { BuildingId, RoomDef } from './buildings';
import { UPPER_FLOORS } from './buildings';

export interface KitItem {
  mat?: MaterialId;
  w?: number;
  h?: number;
  look?: string;
  /** a scattered thing (entities/sections.ts scatterThing) instead of a plain box */
  kind?: string;
  /** small: goes on top of a table / counter / desk */
  small?: boolean;
  /** others can be put on top of it */
  top?: boolean;
  /** how likely it is picked (default 1) */
  weight?: number;
}

export type RoomTheme = 'home' | 'office' | 'shop' | 'food' | 'industrial' | 'lab' | 'museum' | 'civic' | 'cave' | 'sewer' | 'bunker' | 'attic' | 'arcade';

const chair: KitItem = { mat: 'wood', w: 0.45, h: 0.5, look: 'chair', weight: 1.5 };
const table: KitItem = { mat: 'wood', w: 1.1, h: 0.8, look: 'table', top: true, weight: 1.3 };
const desk: KitItem = { mat: 'wood', w: 1.5, h: 0.8, look: 'table', top: true, weight: 1.5 };
const pot: KitItem = { mat: 'plastic', w: 0.4, h: 0.42, look: 'pot' };
const cup: KitItem = { mat: 'porcelain', w: 0.18, h: 0.16, look: 'cup', small: true };
const tv: KitItem = { mat: 'glass', w: 0.8, h: 0.5, look: 'tv', small: true };
const bread: KitItem = { mat: 'hay', w: 0.42, h: 0.3, look: 'bread', small: true };
const vial: KitItem = { mat: 'glass', w: 0.2, h: 0.32, look: 'vial', small: true };
const jar: KitItem = { mat: 'glass', w: 0.32, h: 0.34, look: 'jar', small: true };
const bust: KitItem = { mat: 'stone', w: 0.42, h: 0.45, look: 'bust', small: true };
const sack: KitItem = { mat: 'hay', w: 0.7, h: 0.5, look: 'sack' };
const sofa: KitItem = { mat: 'hay', w: 1.8, h: 0.6, look: 'sofa', weight: 0.7 };
const cabinet: KitItem = { mat: 'metal', w: 0.6, h: 1.3, look: 'cabinet', weight: 0.6 };
const shelf: KitItem = { mat: 'wood', w: 0.9, h: 1.35, look: 'shelf', weight: 0.5 };
const pedestal: KitItem = { mat: 'stone', w: 0.75, h: 1.1, look: 'pedestal', top: true };
const workbench: KitItem = { mat: 'metal', w: 1.7, h: 0.7, look: 'workbench', top: true };
const console_: KitItem = { mat: 'metal', w: 1.7, h: 1.0, look: 'console', weight: 0.7 };
const toolbox: KitItem = { mat: 'metal', w: 0.6, h: 0.32 };
const crate: KitItem = { kind: 'crate', w: 0.75, weight: 1.5 };
const bin: KitItem = { kind: 'bin', w: 0.6, weight: 0.8 };
const gas: KitItem = { kind: 'gas', w: 0.42, weight: 0.5 };
const fuel: KitItem = { kind: 'fuel', w: 0.64, weight: 0.8 };
const cone: KitItem = { kind: 'cone', w: 0.4, weight: 0.6 };
const ext: KitItem = { kind: 'extinguisher', w: 0.3, weight: 0.6 };
const duck: KitItem = { kind: 'duck', w: 0.4, weight: 0.4 };
const gnome: KitItem = { kind: 'gnome', w: 0.32, weight: 0.4 };
const toilet: KitItem = { kind: 'toilet', w: 0.5, weight: 0.3 };
const boulder: KitItem = { kind: 'boulder', w: 1.2 };
const log: KitItem = { kind: 'log', w: 0.84 };
const pinata: KitItem = { kind: 'pinata', w: 0.6, weight: 0.3 };

export const KITS: Record<RoomTheme, KitItem[]> = {
  home: [chair, chair, table, sofa, pot, bin, gnome, duck, toilet, cup, tv, bread],
  office: [desk, chair, chair, cabinet, pot, bin, ext, cup, tv],
  shop: [shelf, table, chair, pot, bin, crate, jar, cup],
  food: [table, table, chair, chair, chair, pot, bin, cup, bread],
  industrial: [crate, crate, fuel, gas, ext, cone, workbench, console_, toolbox, sack],
  lab: [workbench, workbench, cabinet, ext, gas, pot, bin, vial, jar, jar],
  museum: [pedestal, pedestal, chair, bin, cone, bust],
  civic: [desk, chair, chair, cabinet, pot, bin, ext, pedestal, cup, bust],
  cave: [boulder, boulder, crate, log, sack, fuel],
  sewer: [bin, bin, cone, duck, crate, fuel],
  bunker: [crate, crate, cabinet, console_, fuel, gas, ext, sack, table, cup],
  attic: [crate, crate, sack, chair, gnome, duck, pinata, table, toolbox],
  arcade: [chair, chair, bin, cone, pot, table, cup],
};

const THEMES: Partial<Record<BuildingId, RoomTheme>> = {
  police: 'civic', bakery: 'food', apothecary: 'shop', museum: 'museum', pawnshop: 'shop', fireworks: 'shop',
  lab: 'lab', powerhouse: 'industrial', cabin: 'home', cave: 'cave', minehead: 'cave', warehouse2: 'industrial',
  house: 'home', office: 'office', bank: 'civic', cafe: 'food', townhall: 'civic', library: 'civic',
  arcade: 'arcade', haunted: 'attic', lighthouse: 'attic', outfall: 'sewer', bunker: 'bunker',
  firestation: 'industrial', pestcontrol: 'industrial', builders: 'industrial', funeral: 'civic',
};

/** The theme of a room: its building's, or the kind of upper storey it is. */
export function roomTheme(bid: BuildingId, def: RoomDef): RoomTheme {
  if (def === UPPER_FLOORS[0]) return 'home';
  if (def === UPPER_FLOORS[1]) return 'office';
  if (def === UPPER_FLOORS[2]) return 'attic';
  return THEMES[bid] ?? 'home';
}

/** how many things a room should hold in all (its own furniture + dressing) */
export const ROOM_FULL = 12;
/** at least / at most this many dressing pieces on the floor */
export const DRESS_MIN = 3;
export const DRESS_MAX = 8;
