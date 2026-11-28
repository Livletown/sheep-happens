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
  | 'barn' | 'farmhouse' | 'windmill' | 'silo';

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
  roof: 'flat' | 'gable' | 'spire' | 'sawtooth' | 'clock' | 'mill' | 'dome';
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
  clocktower: { id: 'clocktower', sign: '', signColor: '', w: [5, 6], h: [13, 15], wall: '#d2c4a8', trim: '#7a6a4a', roof: 'clock', roofColor: '#5a4a3a' },
};

/** The buildings you can enter (one room each). */
export const ENTERABLE: readonly BuildingId[] = ['police', 'bakery', 'apothecary', 'museum', 'pawnshop', 'fireworks', 'lab', 'powerhouse'];
export const FILLERS: readonly BuildingId[] = ['townhouse', 'tenement', 'church', 'warehouse', 'clocktower'];
/** the farm's buildings, standing apart (the countryside shows between them) */
export const FARM_BUILDINGS: readonly BuildingId[] = ['barn', 'farmhouse', 'windmill', 'silo', 'barn'];
