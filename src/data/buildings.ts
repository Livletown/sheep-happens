/**
 * The town: a row of tall buildings hides the horizon. Some can be entered; each of those holds
 * one find (never everything in one shop) and a little scene: furniture you can wreck and people
 * going about their business. Adding a building = adding a row here (+ its painted decor in
 * render/drawRooms.ts if it has a room).
 */
import type { MaterialId } from './materials';
import type { CreatureType, ObjTag } from '../entities/types';
import { type Item, FIRE_POTION, ACID_POTION, LIGHTNING_POTION, SWORD, PISTOL, AK47, LASER } from './items';

export type BuildingId =
  | 'police' | 'bakery' | 'apothecary' | 'museum' | 'pawnshop' | 'fireworks' | 'lab' | 'powerhouse'
  | 'townhouse' | 'tenement' | 'church' | 'warehouse' | 'clocktower'
  | 'barn' | 'farmhouse' | 'windmill' | 'silo'
  | 'cabin' | 'cave' | 'cliff' | 'minehead' | 'warehouse2' | 'crane' | 'house' | 'bungalow' | 'skyscraper' | 'office' | 'bank' | 'cafe';

/** A piece of furniture: x from the room's left wall (m), `y` = height of its bottom above the floor. */
export interface Furn {
  mat: MaterialId;
  w: number;
  h: number;
  x: number;
  y?: number;
  /** repeat n times to the right, `gap` apart */
  n?: number;
  gap?: number;
  tag?: ObjTag;
  /** potion index that spills (as a cloud) when it breaks: jars of acid, bottles... */
  payload?: number;
  /** a find inside: released when it breaks (or on `releaseOn`) */
  holds?: Item;
  releaseOn?: 'elec' | 'fire';
}

export interface RoomDef {
  wall: string;
  wainscot: string;
  furniture: Furn[];
  npcs: { type: CreatureType; x: number; carries?: Item }[];
  /** what can be got here (how: see the furniture's `holds` and the people's `carries`) */
  item: Item;
}

export interface BuildingDef {
  id: BuildingId;
  /** shop sign ('' = none) */
  sign: string;
  signColor: string;
  w: [number, number];
  h: [number, number];
  wall: string;
  trim: string;
  roof: 'flat' | 'gable' | 'spire' | 'sawtooth' | 'clock' | 'mill' | 'dome' | 'rock' | 'crane';
  /** inside: a shop / house, or a cave (rock walls, darkness, deeper chambers instead of storeys) */
  interior?: 'room' | 'cave';
  roofColor: string;
  room?: RoomDef;
  /** storeys you can go up to (the ground floor is `room`; the others are flats, offices, attics) */
  floors?: number;
}

/** What the upper storeys look like (chosen by building and storey). */
export const UPPER_FLOORS: readonly RoomDef[] = [
  {
    // a flat
    wall: '#e9dccb', wainscot: '#8a6a4a', item: { kind: 'tool', id: 'hammer' },
    furniture: [
      { mat: 'wood', w: 2.2, h: 0.5, x: 5 }, // the bed
      { mat: 'hay', w: 0.6, h: 0.2, x: 4.2, y: 0.5 }, // its pillow
      { mat: 'wood', w: 1.1, h: 2.0, x: 8.6 }, // wardrobe
      { mat: 'wood', w: 1.4, h: 0.8, x: 12.4 }, // table
      { mat: 'wood', w: 0.5, h: 0.5, x: 11.2 }, // chair
      { mat: 'glass', w: 0.3, h: 0.4, x: 12.4, y: 0.8 }, // a vase
      { mat: 'wood', w: 1.2, h: 1.6, x: 14.6 }, // bookcase
    ],
    npcs: [{ type: 'villager', x: 10 }],
  },
  {
    // an office
    wall: '#dfe3e8', wainscot: '#5d6673', item: { kind: 'tool', id: 'hammer' },
    furniture: [
      { mat: 'wood', w: 1.8, h: 0.85, x: 5 },
      { mat: 'wood', w: 1.8, h: 0.85, x: 9.6 },
      { mat: 'metal', w: 0.6, h: 1.3, x: 12.6, n: 2, gap: 0.05 }, // filing cabinets
      { mat: 'plastic', w: 0.45, h: 0.4, x: 14.8 }, // a pot...
      { mat: 'leaves', w: 0.7, h: 0.7, x: 14.8, y: 0.4, tag: 'bush' }, // ...with its plant
    ],
    npcs: [{ type: 'villager', x: 7.2 }],
  },
  {
    // an attic full of junk
    wall: '#cbb894', wainscot: '#6b5a44', item: { kind: 'tool', id: 'hammer' },
    furniture: [
      { mat: 'wood', w: 0.8, h: 0.8, x: 5, n: 3, gap: 0.05, tag: 'crate' },
      { mat: 'wood', w: 0.8, h: 0.8, x: 5.4, y: 0.81, tag: 'crate' },
      { mat: 'hay', w: 1.2, h: 0.6, x: 9.5 }, // an old mattress
      { mat: 'wood', w: 1.0, h: 1.7, x: 12.5 }, // an old wardrobe
      { mat: 'glass', w: 0.6, h: 0.7, x: 14.8 }, // a broken mirror
    ],
    npcs: [],
  },
];


export const BUILDINGS: Record<BuildingId, BuildingDef> = {
  police: {
    id: 'police', floors: 2, sign: 'POLICE', signColor: '#2b4c8c', w: [10, 11], h: [9, 10.5], wall: '#c9cfd8', trim: '#2b4c8c', roof: 'flat', roofColor: '#5d6673',
    room: {
      wall: '#d8dde6', wainscot: '#2b4c8c', item: { kind: 'weapon', i: PISTOL },
      furniture: [
        { mat: 'wood', w: 2, h: 0.85, x: 6 }, // the desk with the pistol on it
        { mat: 'metal', w: 0.6, h: 1.3, x: 9.2, n: 2, gap: 0.05 }, // filing cabinets
        { mat: 'metal', w: 0.18, h: 2.3, x: 12.5, n: 5, gap: 0.42 }, // cell bars
        { mat: 'wood', w: 1.2, h: 0.5, x: 16.2 }, // the cell bench
      ],
      npcs: [{ type: 'police', x: 7.8 }, { type: 'police', x: 10.6 }, { type: 'villager', x: 15.8 }],
    },
  },
  bakery: {
    id: 'bakery', floors: 2, sign: 'BAKERY', signColor: '#b5651d', w: [8.5, 10], h: [8, 9.5], wall: '#f1dcc0', trim: '#b5651d', roof: 'gable', roofColor: '#a5523a',
    room: {
      wall: '#f6e6cf', wainscot: '#c98b4f', item: { kind: 'potion', i: FIRE_POTION },
      furniture: [
        { mat: 'wood', w: 3, h: 0.95, x: 6.5 }, // counter
        { mat: 'hay', w: 0.5, h: 0.4, x: 5.6, y: 0.95, n: 3, gap: 0.1 }, // loaves on the counter
        { mat: 'metal', w: 1.6, h: 1.5, x: 12.6 }, // the oven (the fire potion warms on top)
        { mat: 'hay', w: 0.7, h: 0.55, x: 15.3, n: 2, gap: 0.05 }, // flour sacks
        { mat: 'hay', w: 0.7, h: 0.55, x: 15.65, y: 0.56 },
      ],
      npcs: [{ type: 'villager', x: 8.6, carries: { kind: 'potion', i: FIRE_POTION } }, { type: 'villager', x: 4.5 }],
    },
  },
  apothecary: {
    id: 'apothecary', floors: 2, sign: 'APOTHECARY', signColor: '#3f7a4a', w: [8, 9.5], h: [8.5, 10], wall: '#dfe8d4', trim: '#3f7a4a', roof: 'gable', roofColor: '#5b6b4a',
    room: {
      wall: '#e7efdc', wainscot: '#3f7a4a', item: { kind: 'potion', i: ACID_POTION },
      furniture: [
        { mat: 'wood', w: 4.6, h: 1.15, x: 6.6 }, // a cabinet of jars...
        { mat: 'glass', w: 0.32, h: 0.42, x: 4.75, y: 1.15, n: 7, gap: 0.22, tag: 'block', payload: ACID_POTION, holds: { kind: 'potion', i: ACID_POTION } }, // ...of acid
        { mat: 'wood', w: 2.6, h: 0.9, x: 11 }, // counter
        { mat: 'glass', w: 0.3, h: 0.36, x: 10.3, y: 0.91, n: 3, gap: 0.25, payload: 3 /* water */ },
        { mat: 'wood', w: 1.4, h: 0.85, x: 15 }, // the table with the acid potion
      ],
      npcs: [{ type: 'villager', x: 12.8 }],
    },
  },
  museum: {
    id: 'museum', floors: 2, sign: 'MUSEUM', signColor: '#6b4a8c', w: [11, 12], h: [10, 11.5], wall: '#e8e2d6', trim: '#8a7a5a', roof: 'gable', roofColor: '#7d7468',
    room: {
      wall: '#efe7d8', wainscot: '#6b4a8c', item: { kind: 'weapon', i: SWORD },
      furniture: [
        { mat: 'stone', w: 0.8, h: 1.0, x: 5 }, // pedestals
        { mat: 'glass', w: 0.5, h: 0.6, x: 5, y: 1.0 }, // a precious vase
        { mat: 'stone', w: 0.8, h: 1.0, x: 9 }, // the sword's pedestal
        { mat: 'glass', w: 0.08, h: 1.0, x: 8.66, y: 1.0, holds: { kind: 'weapon', i: SWORD } }, // the sword's display case
        { mat: 'glass', w: 0.08, h: 1.0, x: 9.34, y: 1.0, holds: { kind: 'weapon', i: SWORD } },
        { mat: 'metal', w: 0.55, h: 1.5, x: 12.5 }, // a suit of armour
        { mat: 'metal', w: 0.4, h: 0.4, x: 12.5, y: 1.5 },
        { mat: 'stone', w: 0.5, h: 0.5, x: 15, n: 3, gap: 0.1 }, // a dinosaur's vertebrae
        { mat: 'stone', w: 0.5, h: 0.5, x: 15.3, y: 0.51 },
      ],
      npcs: [{ type: 'villager', x: 7 }, { type: 'villager', x: 13.8 }],
    },
  },
  pawnshop: {
    id: 'pawnshop', floors: 2, sign: 'PAWN SHOP', signColor: '#8c6a2b', w: [8, 9], h: [8, 9.5], wall: '#d9c7a6', trim: '#5a4a2a', roof: 'flat', roofColor: '#6b5a44',
    room: {
      wall: '#cbb894', wainscot: '#5a4a2a', item: { kind: 'weapon', i: AK47 },
      furniture: [
        { mat: 'wood', w: 3.2, h: 1.0, x: 7.5 }, // counter
        { mat: 'glass', w: 1.4, h: 0.4, x: 7.5, y: 1.0 }, // glass display
        { mat: 'wood', w: 0.75, h: 0.75, x: 11.5, n: 2, gap: 0.05, tag: 'crate' },
        { mat: 'wood', w: 0.75, h: 0.75, x: 11.9, y: 0.76, tag: 'crate' },
        { mat: 'metal', w: 1.1, h: 1.0, x: 15.5, holds: { kind: 'weapon', i: AK47 } }, // the safe: the AK-47 is inside
      ],
      npcs: [{ type: 'villager', x: 9.6 }],
    },
  },
  fireworks: {
    id: 'fireworks', floors: 1, sign: 'FIREWORKS', signColor: '#c0392b', w: [8, 9], h: [8, 9], wall: '#f3d6d0', trim: '#c0392b', roof: 'gable', roofColor: '#7a2a22',
    room: {
      wall: '#fbe3dc', wainscot: '#c0392b', item: { kind: 'weapon', i: 3 }, // (the heavy police squad has it; the shop only sells fireworks)
      furniture: [
        { mat: 'tnt', w: 0.5, h: 0.5, x: 6, n: 4, gap: 0.05 }, // boxes of fireworks (careful!)
        { mat: 'tnt', w: 0.5, h: 0.5, x: 6.3, y: 0.51, n: 3, gap: 0.05 },
        { mat: 'wood', w: 2, h: 0.85, x: 10.5 },
        { mat: 'wood', w: 1.6, h: 0.85, x: 14.5 }, // the rocket launcher's table
      ],
      npcs: [{ type: 'villager', x: 12.5 }],
    },
  },
  lab: {
    id: 'lab', floors: 3, sign: 'LABORATORY', signColor: '#2b7a8c', w: [10, 11], h: [10, 12], wall: '#d6e4e8', trim: '#2b7a8c', roof: 'flat', roofColor: '#4d5d63',
    room: {
      wall: '#e4eff2', wainscot: '#2b7a8c', item: { kind: 'weapon', i: LASER },
      furniture: [
        { mat: 'metal', w: 2.4, h: 0.9, x: 6.5 }, // bench
        { mat: 'glass', w: 0.26, h: 0.38, x: 5.7, y: 0.91, n: 4, gap: 0.2, payload: 4 /* frost */ },
        { mat: 'metal', w: 2, h: 0.9, x: 12 }, // the laser's bench
        { mat: 'metal', w: 0.5, h: 2.3, x: 15.5, holds: { kind: 'weapon', i: LASER }, releaseOn: 'elec' }, // a tesla coil: give it a jolt
        { mat: 'metal', w: 0.9, h: 0.25, x: 15.5, y: 2.3 },
      ],
      npcs: [{ type: 'villager', x: 9.3 }],
    },
  },
  powerhouse: {
    id: 'powerhouse', floors: 1, sign: 'POWER STATION', signColor: '#d4a800', w: [10, 12], h: [9, 11], wall: '#b9b2a6', trim: '#4a453e', roof: 'sawtooth', roofColor: '#5a554e',
    room: {
      wall: '#c9c2b6', wainscot: '#d4a800', item: { kind: 'potion', i: LIGHTNING_POTION },
      furniture: [
        { mat: 'metal', w: 1.8, h: 1.9, x: 6 }, // generators
        { mat: 'metal', w: 1.8, h: 1.9, x: 9.5 },
        { mat: 'wood', w: 1.4, h: 0.8, x: 14.5 }, // the engineer's table...
        { mat: 'castiron', w: 0.5, h: 0.6, x: 14.5, y: 0.8, holds: { kind: 'potion', i: LIGHTNING_POTION }, payload: LIGHTNING_POTION }, // ...with the cast-iron fuse box: smash it
      ],
      npcs: [{ type: 'villager', x: 12 }],
    },
  },
  townhouse: { id: 'townhouse', sign: '', signColor: '', w: [6, 8], h: [8, 10], wall: '#e6d3b8', trim: '#8a6a4a', roof: 'gable', roofColor: '#a5523a' },
  tenement: { id: 'tenement', sign: '', signColor: '', w: [8, 10], h: [11, 14], wall: '#d8b8a0', trim: '#7a5a4a', roof: 'flat', roofColor: '#6b5a50' },
  church: { id: 'church', sign: '', signColor: '', w: [8, 9], h: [10, 11], wall: '#d9d4c8', trim: '#8a8478', roof: 'spire', roofColor: '#5f6b7a' },
  warehouse: { id: 'warehouse', sign: '', signColor: '', w: [10, 12], h: [8, 9], wall: '#b5a08a', trim: '#5a4a3a', roof: 'sawtooth', roofColor: '#6b6258' },
  barn: { id: 'barn', sign: '', signColor: '', w: [8, 9], h: [5.5, 6.5], wall: '#b0402f', trim: '#f2ead8', roof: 'gable', roofColor: '#5a4a3a' },
  farmhouse: { id: 'farmhouse', sign: '', signColor: '', w: [6, 7], h: [6, 7], wall: '#efe2c4', trim: '#7a5a3a', roof: 'gable', roofColor: '#8d4a32' },
  windmill: { id: 'windmill', sign: '', signColor: '', w: [3.6, 4.2], h: [9, 10], wall: '#e8e0cc', trim: '#6b5a44', roof: 'mill', roofColor: '#6b5a44' },
  silo: { id: 'silo', sign: '', signColor: '', w: [3, 3.4], h: [8, 9.5], wall: '#c9ccd0', trim: '#6b7076', roof: 'dome', roofColor: '#8a9096' },
  // ---- the new places
  cabin: {
    id: 'cabin', floors: 1, sign: "HUNTER'S CABIN", signColor: '#5a3a22', w: [7, 8], h: [6, 7], wall: '#8b5e34', trim: '#4a3626', roof: 'gable', roofColor: '#4d3e2d',
    room: {
      wall: '#a8784a', wainscot: '#5a3a22', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 1.6, h: 0.8, x: 6 }, // table
        { mat: 'wood', w: 0.5, h: 0.5, x: 4.8 },
        { mat: 'stone', w: 1.4, h: 1.6, x: 10 }, // fireplace
        { mat: 'wood', w: 0.42, h: 0.3, x: 10, y: 1.6, n: 2, gap: 0.05, tag: 'log' },
        { mat: 'hay', w: 2, h: 0.4, x: 14 }, // a straw bed
        { mat: 'fruit', w: 0.42, h: 0.34, x: 6, y: 0.8, tag: 'melon' },
      ],
      npcs: [{ type: 'villager', x: 8 }],
    },
  },
  cave: {
    id: 'cave', floors: 2, interior: 'cave', sign: '', signColor: '', w: [10, 12], h: [7, 9], wall: '#6b6258', trim: '#3d3833', roof: 'rock', roofColor: '#5a534b',
    room: {
      wall: '#3d3833', wainscot: '#2b2724', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'stone', w: 0.6, h: 1.4, x: 5 }, // stalagmites
        { mat: 'stone', w: 0.5, h: 0.9, x: 7.5 },
        { mat: 'glass', w: 0.4, h: 0.7, x: 10, n: 3, gap: 0.1 }, // crystals
        { mat: 'stone', w: 1.2, h: 1.0, x: 14, tag: 'boulder' },
        { mat: 'mushroom', w: 0.5, h: 0.5, x: 12.5 },
      ],
      npcs: [],
    },
  },
  cliff: { id: 'cliff', sign: '', signColor: '', w: [9, 14], h: [9, 14], wall: '#7a7066', trim: '#4a443e', roof: 'rock', roofColor: '#6b6258' },
  minehead: {
    id: 'minehead', floors: 2, interior: 'cave', sign: 'MINE', signColor: '#5a4a3a', w: [9, 11], h: [9, 11], wall: '#7a7066', trim: '#4a3626', roof: 'rock', roofColor: '#6b6258',
    room: {
      wall: '#4a4038', wainscot: '#2b2420', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 0.3, h: 2.6, x: 4, n: 4, gap: 3.6 }, // pit props
        { mat: 'metal', w: 1.8, h: 0.7, x: 7.5, tag: 'minecart' },
        { mat: 'tnt', w: 0.55, h: 0.45, x: 12, n: 2, gap: 0.05, tag: 'tnt' }, // blasting boxes
        { mat: 'stone', w: 1, h: 0.8, x: 15.5, tag: 'boulder' },
      ],
      npcs: [{ type: 'villager', x: 10 }],
    },
  },
  warehouse2: {
    id: 'warehouse2', floors: 1, sign: 'WAREHOUSE 7', signColor: '#3b5f8a', w: [12, 14], h: [8, 9], wall: '#8a929a', trim: '#3b4248', roof: 'sawtooth', roofColor: '#5d6470',
    room: {
      wall: '#9aa2aa', wainscot: '#3b5f8a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'metal', w: 3.2, h: 1.4, x: 6, tag: 'container' },
        { mat: 'wood', w: 0.8, h: 0.8, x: 10, n: 3, gap: 0.05, tag: 'crate' },
        { mat: 'wood', w: 0.8, h: 0.8, x: 10.4, y: 0.81, n: 2, gap: 0.05, tag: 'crate' },
        { mat: 'metal', w: 0.42, h: 1.1, x: 14.5, n: 2, gap: 0.15, tag: 'gas' },
      ],
      npcs: [{ type: 'villager', x: 12.5 }],
    },
  },
  crane: { id: 'crane', sign: '', signColor: '', w: [5, 6], h: [16, 20], wall: '#e0a030', trim: '#6b4a1a', roof: 'crane', roofColor: '#e0a030' },
  house: {
    id: 'house', floors: 2, sign: '', signColor: '', w: [8, 9], h: [8, 9], wall: '#f2e6d0', trim: '#7a5a44', roof: 'gable', roofColor: '#9a4a3a',
    room: {
      wall: '#f4e9d8', wainscot: '#9a7a5a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'hay', w: 2.2, h: 0.6, x: 5, tag: 'block' }, // the sofa
        { mat: 'glass', w: 1.2, h: 0.8, x: 9, y: 0.6 }, // the TV...
        { mat: 'wood', w: 1.4, h: 0.6, x: 9 }, // ...on its cabinet
        { mat: 'wood', w: 1.6, h: 0.8, x: 13 }, // dining table
        { mat: 'fruit', w: 0.42, h: 0.34, x: 13, y: 0.8, tag: 'melon' },
        { mat: 'porcelain', w: 0.5, h: 0.45, x: 16, tag: 'toilet' },
      ],
      npcs: [{ type: 'villager', x: 7 }, { type: 'villager', x: 11.5 }],
    },
  },
  bungalow: { id: 'bungalow', sign: '', signColor: '', w: [7, 8], h: [5.5, 6.5], wall: '#e8dcc8', trim: '#6b8a5a', roof: 'gable', roofColor: '#6b5a4a' },
  skyscraper: { id: 'skyscraper', sign: '', signColor: '', w: [9, 12], h: [17, 26], wall: '#8aa0b0', trim: '#3b4a56', roof: 'flat', roofColor: '#4a5a66' },
  office: {
    id: 'office', floors: 4, sign: 'MEGACORP', signColor: '#2b3a4a', w: [11, 12], h: [20, 24], wall: '#a8b8c4', trim: '#2b3a4a', roof: 'flat', roofColor: '#3b4a56',
    room: {
      wall: '#e8ecef', wainscot: '#2b3a4a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 2.4, h: 0.9, x: 7 }, // reception desk
        { mat: 'glass', w: 0.5, h: 0.9, x: 11, payload: 3 }, // the water cooler
        { mat: 'plastic', w: 0.45, h: 0.4, x: 14 },
        { mat: 'leaves', w: 0.8, h: 0.8, x: 14, y: 0.4, tag: 'bush' },
      ],
      npcs: [{ type: 'villager', x: 8.6 }, { type: 'police', x: 12.5 }],
    },
  },
  bank: {
    id: 'bank', floors: 1, sign: 'BANK', signColor: '#8a6a1a', w: [11, 12], h: [12, 14], wall: '#e0d8c4', trim: '#8a6a1a', roof: 'flat', roofColor: '#7d7468',
    room: {
      wall: '#efe7d2', wainscot: '#8a6a1a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 3, h: 1.0, x: 6.5 }, // the counter
        { mat: 'glass', w: 2.6, h: 0.7, x: 6.5, y: 1.0 },
        { mat: 'metal', w: 2.2, h: 2.4, x: 14.5, tag: 'atm' }, // THE VAULT (full of money)
        { mat: 'metal', w: 0.8, h: 1.6, x: 11, tag: 'atm' },
      ],
      npcs: [{ type: 'villager', x: 8.5 }, { type: 'police', x: 12 }],
    },
  },
  cafe: {
    id: 'cafe', floors: 1, sign: 'CAFÉ', signColor: '#6b3a22', w: [8, 9], h: [9, 10], wall: '#e8d4bc', trim: '#6b3a22', roof: 'flat', roofColor: '#6b5a44',
    room: {
      wall: '#f2e0c8', wainscot: '#6b3a22', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 1.0, h: 0.8, x: 5, n: 3, gap: 1.4 }, // tables
        { mat: 'porcelain', w: 0.25, h: 0.25, x: 5, y: 0.8, n: 3, gap: 2.15 }, // cups
        { mat: 'metal', w: 1.2, h: 1.3, x: 14.5 }, // the coffee machine
        { mat: 'fruit', w: 0.5, h: 0.3, x: 14.5, y: 1.3, tag: 'melon' }, // a cake
      ],
      npcs: [{ type: 'villager', x: 7 }, { type: 'villager', x: 11 }],
    },
  },
  clocktower: { id: 'clocktower', sign: '', signColor: '', w: [5, 6], h: [13, 15], wall: '#d2c4a8', trim: '#7a6a4a', roof: 'clock', roofColor: '#5a4a3a' },
};

/** The buildings you can enter (one room each). */
export const ENTERABLE: readonly BuildingId[] = ['police', 'bakery', 'apothecary', 'museum', 'pawnshop', 'fireworks', 'lab', 'powerhouse'];
export const FILLERS: readonly BuildingId[] = ['townhouse', 'tenement', 'church', 'warehouse', 'clocktower'];
/** What the far layer of each new place is made of: [enterable buildings], [fillers], gap between buildings (m) */
export const SECTION_SKYLINE: Record<string, { enter: BuildingId[]; fill: BuildingId[]; gap: [number, number] }> = {
  forest: { enter: ['cabin', 'cave'], fill: ['cliff'], gap: [8, 16] },
  mine: { enter: ['minehead'], fill: ['cliff', 'cliff'], gap: [0, 2] },
  harbour: { enter: ['warehouse2'], fill: ['crane', 'warehouse', 'warehouse'], gap: [0, 4] },
  suburbs: { enter: ['house', 'house'], fill: ['bungalow', 'bungalow'], gap: [3, 6] },
  downtown: { enter: ['office', 'bank', 'cafe'], fill: ['skyscraper', 'skyscraper', 'tenement'], gap: [0, 0] },
};
/** the farm's buildings, standing apart (the countryside shows between them) */
export const FARM_BUILDINGS: readonly BuildingId[] = ['barn', 'farmhouse', 'windmill', 'silo', 'barn'];
