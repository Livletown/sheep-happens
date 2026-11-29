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
  | 'cabin' | 'cave' | 'cliff' | 'minehead' | 'warehouse2' | 'crane' | 'house' | 'bungalow' | 'skyscraper' | 'office' | 'bank' | 'cafe'
  | 'townhall' | 'library' | 'arcade' | 'haunted' | 'lighthouse' | 'outfall' | 'bunker'
  | 'firestation' | 'pestcontrol' | 'builders' | 'funeral';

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
  /** how it is drawn (else guessed from its size and material: rooms.ts inferLook) */
  look?: string;
}

export interface RoomDef {
  wall: string;
  wainscot: string;
  furniture: Furn[];
  npcs: { type: CreatureType; x: number; carries?: Item; name?: string; lines?: string[] }[];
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
  interior?: 'room' | 'cave' | 'sewer' | 'bunker';
  roofColor: string;
  room?: RoomDef;
  /** storeys you can go up to (the ground floor is `room`; the others are flats, offices, attics) */
  floors?: number;
  /** the rooms of the storeys above (or the levels below, underground): levels[k - 1] is storey k */
  levels?: RoomDef[];
}

/** Underground places: the door button says DEEPER / BACK UP, no windows. */
export function underground(def: BuildingDef): boolean {
  return def.interior === 'cave' || def.interior === 'sewer' || def.interior === 'bunker';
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
        { mat: 'glass', w: 0.08, h: 1.0, x: 8.66, y: 1.0, tag: 'replica' }, // the sword's display case (a replica: the real one is in a stone in the woods)
        { mat: 'glass', w: 0.08, h: 1.0, x: 9.34, y: 1.0, tag: 'replica' },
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
        { mat: 'rubber', w: 0.35, h: 0.32, x: 16, y: 0.45, tag: 'duck' }, // the bath duck, on the cistern
        { mat: 'wood', w: 0.35, h: 0.55, x: 11, y: 1.6, tag: 'cuckoo' },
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
        { mat: 'metal', w: 0.95, h: 1.85, x: 16.4, tag: 'vending' },
        { mat: 'metal', w: 0.3, h: 0.7, x: 4.4, tag: 'extinguisher' },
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
        { mat: 'wood', w: 1.0, h: 1.5, x: 16.6, tag: 'jukebox' },
      ],
      npcs: [{ type: 'villager', x: 7 }, { type: 'villager', x: 11 }],
    },
  },
  // ---- more places
  townhall: {
    id: 'townhall', floors: 2, sign: 'TOWN HALL', signColor: '#2b4a7a', w: [10, 11], h: [11, 12.5], wall: '#e6dcc6', trim: '#2b4a7a', roof: 'clock', roofColor: '#4a5a6a',
    room: {
      wall: '#efe5cf', wainscot: '#2b4a7a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 2.6, h: 1.0, x: 7 }, // the mayor's desk
        { mat: 'paper', w: 0.5, h: 0.2, x: 6.5, y: 1.0, tag: 'book' }, // speeches
        { mat: 'wood', w: 0.35, h: 0.55, x: 9.4, y: 1.4, tag: 'cuckoo' }, // a cuckoo clock (on a shelf)
        { mat: 'wood', w: 0.9, h: 1.4, x: 9.4 },
        { mat: 'stone', w: 0.7, h: 1.2, x: 13 }, // the founder's bust
        { mat: 'stone', w: 0.5, h: 0.5, x: 13, y: 1.2 },
        { mat: 'metal', w: 0.3, h: 0.7, x: 15.8, tag: 'extinguisher' },
      ],
      npcs: [{ type: 'villager', x: 5, name: 'Mayor Bumble', lines: [
        'Ah, a tourist! Welcome to our lovely town. Please do not set it on fire.',
        'Our town was built on an ancient mushroom forest. Paved it all. Progress!',
        'Sometimes I hear whispering under the floor. The plumbers say it is just the sewers.',
        'You again? Off you go, the elections are coming. Here: a commemorative coin.',
      ] }],
    },
    levels: [{
      // the council chamber
      wall: '#e4dccb', wainscot: '#2b4a7a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 5, h: 0.9, x: 8 }, // the long council table
        { mat: 'wood', w: 0.5, h: 0.5, x: 5.6, n: 5, gap: 0.7 },
        { mat: 'glass', w: 0.3, h: 0.4, x: 7, y: 0.9, n: 3, gap: 0.8, payload: 3 },
        { mat: 'paper', w: 0.8, h: 0.6, x: 15.5, tag: 'pinata' }, // the mayor's birthday
      ],
      npcs: [{ type: 'villager', x: 6.8 }, { type: 'villager', x: 10.4 }],
    }],
  },
  library: {
    id: 'library', floors: 1, sign: 'LIBRARY', signColor: '#5a3a6a', w: [9, 10], h: [9, 10], wall: '#d8cbb4', trim: '#5a3a6a', roof: 'gable', roofColor: '#6b4a5a',
    room: {
      wall: '#e8dcc4', wainscot: '#5a3a6a', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 2.2, h: 1.9, x: 4.5 }, // bookcases...
        { mat: 'paper', w: 0.18, h: 0.4, x: 3.6, y: 1.9, n: 7, gap: 0.08, tag: 'book' }, // ...with books
        { mat: 'wood', w: 2.2, h: 1.9, x: 8.2 },
        { mat: 'paper', w: 0.18, h: 0.4, x: 7.3, y: 1.9, n: 3, gap: 0.08, tag: 'book' },
        { mat: 'paper', w: 0.18, h: 0.4, x: 8.08, y: 1.9, tag: 'redbook' }, // a red one that sticks out...
        { mat: 'paper', w: 0.18, h: 0.4, x: 8.34, y: 1.9, n: 3, gap: 0.08, tag: 'book' },
        { mat: 'wood', w: 2.0, h: 0.8, x: 12.5 }, // reading table
        { mat: 'paper', w: 0.5, h: 0.12, x: 12.2, y: 0.8, tag: 'book' },
        { mat: 'wood', w: 0.5, h: 0.5, x: 14.2 },
      ],
      npcs: [{ type: 'villager', x: 11, name: 'Librarian Quill', lines: [
        'SHHHH! ...Sorry. Welcome. Please do not burn the books. Or the librarian.',
        'We have a book on everything. Mushrooms, wizards, gnomes... especially gnomes.',
        'One book in this library is not like the others. I would not touch it. Probably.',
      ] }],
    },
  },
  arcade: {
    id: 'arcade', floors: 1, sign: 'ARCADE', signColor: '#c2185b', w: [9, 10], h: [9, 11], wall: '#3a2a5a', trim: '#ff4fa3', roof: 'flat', roofColor: '#2a1f40',
    room: {
      wall: '#2a2040', wainscot: '#ff4fa3', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 0.9, h: 1.8, x: 4.5, n: 3, gap: 0.6, tag: 'arcade' }, // the cabinets
        { mat: 'wood', w: 1.0, h: 1.5, x: 10.5, tag: 'jukebox' },
        { mat: 'metal', w: 0.95, h: 1.85, x: 13, tag: 'vending' },
        { mat: 'rubber', w: 0.4, h: 0.4, x: 15, n: 2, gap: 0.2, tag: 'duck' }, // prizes
        { mat: 'rubber', w: 0.4, h: 0.4, x: 15.3, y: 0.41, tag: 'duck' },
      ],
      npcs: [{ type: 'villager', x: 8, name: 'Pixel Pete', lines: [
        'Hi-score: 9,999,990. Mine. Do not touch my cabinet.',
        'They say if every machine in here goes GAME OVER at once, something happens.',
        'Insert coin. ...You do not have a coin? Then shoo.',
      ] }],
    },
  },
  haunted: {
    id: 'haunted', floors: 2, sign: '', signColor: '', w: [8, 9], h: [9, 10.5], wall: '#7a7480', trim: '#3a3440', roof: 'gable', roofColor: '#3a3440',
    room: {
      wall: '#5a5460', wainscot: '#2a2430', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 1.8, h: 0.8, x: 6 }, // a dusty table
        { mat: 'glass', w: 0.25, h: 0.5, x: 6, y: 0.8, payload: 1 }, // a jar of something growing
        { mat: 'wood', w: 1.1, h: 2.1, x: 10 }, // a coffin? a wardrobe. probably.
        { mat: 'wood', w: 0.35, h: 0.55, x: 13.5, y: 1.6, tag: 'cuckoo' },
        { mat: 'wood', w: 0.7, h: 1.6, x: 13.5 },
        { mat: 'paper', w: 0.18, h: 0.4, x: 15.5, n: 3, gap: 0.08, tag: 'book' },
      ],
      npcs: [],
    },
    levels: [{
      // the attic (someone lives here... at night)
      wall: '#4a4450', wainscot: '#2a2430', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 1.6, h: 0.5, x: 6 }, // an old bed
        { mat: 'glass', w: 0.6, h: 0.9, x: 10 }, // a mirror
        { mat: 'wood', w: 0.8, h: 0.8, x: 14, tag: 'crate' },
      ],
      npcs: [],
    }],
  },
  lighthouse: {
    id: 'lighthouse', floors: 3, sign: 'LIGHTHOUSE', signColor: '#b03a2e', w: [4.2, 4.8], h: [17, 19], wall: '#f2efe8', trim: '#b03a2e', roof: 'dome', roofColor: '#b03a2e',
    room: {
      wall: '#e8e4da', wainscot: '#b03a2e', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'wood', w: 1.4, h: 0.8, x: 6 }, // the captain's table
        { mat: 'glass', w: 0.25, h: 0.45, x: 6.2, y: 0.8 }, // a ship in a bottle
        { mat: 'hay', w: 0.9, h: 0.5, x: 9 }, // a coil of rope
        { mat: 'wood', w: 0.6, h: 0.6, x: 12, n: 2, gap: 0.05, tag: 'crate' },
        { mat: 'rubber', w: 0.4, h: 0.4, x: 14.5, tag: 'duck' },
      ],
      npcs: [{ type: 'villager', x: 8, name: 'Captain Brine', lines: [
        'Arr. Forty years I kept this light. Never saw a wizard. Until now.',
        'Down at the outfall, the sewers run under the whole town. Things live down there. BIG things.',
        'At the top of my tower there is something golden. Been there since my grandfather. Never dared to touch it.',
      ] }],
    },
    levels: [
      {
        // the keeper's quarters
        wall: '#e4dfd4', wainscot: '#7a8a9a', item: { kind: 'tool', id: 'hammer' },
        furniture: [
          { mat: 'wood', w: 1.8, h: 0.5, x: 6 }, // a hammock-ish bed
          { mat: 'wood', w: 0.35, h: 0.55, x: 10, y: 1.4, tag: 'cuckoo' },
          { mat: 'wood', w: 0.9, h: 1.4, x: 10 },
          { mat: 'metal', w: 0.3, h: 0.7, x: 14, tag: 'extinguisher' },
        ],
        npcs: [],
      },
      {
        // the lamp room: the golden mushroom
        wall: '#f4f0e0', wainscot: '#b03a2e', item: { kind: 'tool', id: 'hammer' },
        furniture: [
          { mat: 'glass', w: 1.6, h: 1.6, x: 8 }, // the great lens
          { mat: 'metal', w: 0.8, h: 0.6, x: 13 },
          { mat: 'mushroom', w: 0.5, h: 0.5, x: 13, y: 0.6, tag: 'golden' }, // ✨
        ],
        npcs: [],
      },
    ],
  },
  outfall: {
    id: 'outfall', floors: 2, interior: 'sewer', sign: 'SEWER OUTFALL', signColor: '#4a6a4a', w: [7, 8], h: [5, 6], wall: '#8a8d86', trim: '#4a4d46', roof: 'flat', roofColor: '#6a6d66',
    room: {
      wall: '#4a4d3e', wainscot: '#2a2d22', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'metal', w: 0.6, h: 0.9, x: 5, tag: 'fuel' }, // a drum someone dumped
        { mat: 'rubber', w: 0.4, h: 0.4, x: 7, tag: 'duck' }, // lost bath toys
        { mat: 'rubber', w: 0.4, h: 0.4, x: 7.8, tag: 'duck' },
        { mat: 'wood', w: 0.75, h: 0.75, x: 11, tag: 'crate' },
        { mat: 'plastic', w: 0.6, h: 0.9, x: 14, tag: 'bin' },
      ],
      npcs: [{ type: 'villager', x: 9, name: 'Sewer Sid', lines: [
        'Mind the smell. You get used to it. No you do not.',
        'Deeper down... do not go deeper down. Something bit my mop in half.',
        'Gators? In the sewers? Ha! ...Ha. Ha.',
      ] }],
    },
    levels: [{
      // the deep sewer: the legend is real
      wall: '#3a3d30', wainscot: '#1e2118', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'rubber', w: 2.4, h: 0.55, x: 11, tag: 'gator' },
        { mat: 'rubber', w: 0.4, h: 0.4, x: 5, n: 3, gap: 0.3, tag: 'duck' },
        { mat: 'metal', w: 0.5, h: 0.5, x: 15.5, n: 2, gap: 0.05, tag: 'can' },
      ],
      npcs: [],
    }],
  },
  bunker: {
    id: 'bunker', floors: 3, interior: 'bunker', sign: 'KEEP OUT', signColor: '#8a7a1a', w: [6, 7], h: [4.5, 5.5], wall: '#7a7d72', trim: '#3a3d32', roof: 'rock', roofColor: '#5a6a4a',
    room: {
      wall: '#5a5d52', wainscot: '#3a3d32', item: { kind: 'tool', id: 'hammer' },
      furniture: [
        { mat: 'metal', w: 0.9, h: 1.8, x: 5, n: 2, gap: 0.1 }, // lockers
        { mat: 'wood', w: 0.75, h: 0.75, x: 9, n: 3, gap: 0.05, tag: 'crate' }, // rations
        { mat: 'wood', w: 0.75, h: 0.75, x: 9.4, y: 0.76, tag: 'crate' },
        { mat: 'metal', w: 0.3, h: 0.7, x: 13, tag: 'extinguisher' },
        { mat: 'metal', w: 0.42, h: 1.1, x: 15, tag: 'gas' },
      ],
      npcs: [{ type: 'villager', x: 11.5, name: 'Old Hermit Fen', lines: [
        'Who goes there! Oh. A wizard. Fine. They built this in case of "the big one".',
        'Three levels down there is a big red button. NOBODY presses the big red button.',
        'Mushrooms are smarter than people, you know. They talk to each other under the ground. They are talking about YOU.',
      ] }],
    },
    levels: [
      {
        // the dormitory
        wall: '#55584c', wainscot: '#3a3d32', item: { kind: 'tool', id: 'hammer' },
        furniture: [
          { mat: 'metal', w: 1.8, h: 0.5, x: 5, n: 3, gap: 1.2 }, // bunk beds
          { mat: 'metal', w: 1.8, h: 0.1, x: 5, y: 1.2, n: 3, gap: 1.2 },
          { mat: 'metal', w: 0.95, h: 1.85, x: 15.5, tag: 'vending' },
          { mat: 'wood', w: 0.8, h: 0.6, x: 12.5, tag: 'crate', holds: { kind: 'tool', id: 'trap' } }, // a survivalist's trap kit
        ],
        npcs: [],
      },
      {
        // the control room
        wall: '#4a4d42', wainscot: '#8a7a1a', item: { kind: 'tool', id: 'hammer' },
        furniture: [
          { mat: 'metal', w: 3.4, h: 1.0, x: 9 }, // the console...
          { mat: 'glass', w: 0.5, h: 0.3, x: 9, y: 1.0, tag: 'button' }, // ...and its big red button under glass
          { mat: 'metal', w: 0.7, h: 1.9, x: 5, n: 2, gap: 0.1 }, // computers
          { mat: 'metal', w: 0.7, h: 1.9, x: 13.5, n: 2, gap: 0.1 },
        ],
        npcs: [],
      },
    ],
  },
  // ---- the workers' buildings (see entities/workers.ts)
  firestation: { id: 'firestation', sign: 'FIRE STATION', signColor: '#c62828', w: [10, 11], h: [9, 10], wall: '#c9b8a6', trim: '#c62828', roof: 'flat', roofColor: '#7a2a22' },
  pestcontrol: { id: 'pestcontrol', sign: 'PEST CONTROL', signColor: '#2e7d32', w: [7, 8], h: [7, 8], wall: '#dfe8d4', trim: '#2e7d32', roof: 'flat', roofColor: '#4a5a44' },
  builders: { id: 'builders', sign: "BUILDERS' YARD", signColor: '#e65100', w: [8, 9], h: [6, 7], wall: '#c8b89a', trim: '#e65100', roof: 'sawtooth', roofColor: '#6b5a44' },
  funeral: { id: 'funeral', sign: 'FUNERAL HOME', signColor: '#3a3440', w: [7, 8], h: [8, 9], wall: '#bdb6c4', trim: '#3a3440', roof: 'gable', roofColor: '#3a3440' },
  clocktower: { id: 'clocktower', sign: '', signColor: '', w: [5, 6], h: [13, 15], wall: '#d2c4a8', trim: '#7a6a4a', roof: 'clock', roofColor: '#5a4a3a' },
};

/** The buildings you can enter (one room each). */
export const ENTERABLE: readonly BuildingId[] = ['police', 'bakery', 'apothecary', 'museum', 'townhall', 'firestation', 'funeral'];
export const FILLERS: readonly BuildingId[] = ['townhouse', 'tenement', 'church', 'warehouse', 'clocktower'];
/** What the far layer of each new place is made of: [enterable buildings], [fillers], gap between buildings (m) */
export const SECTION_SKYLINE: Record<string, { enter: BuildingId[]; fill: BuildingId[]; gap: [number, number] }> = {
  forest: { enter: ['cabin', 'cave', 'bunker'], fill: ['cliff'], gap: [6, 12] },
  mine: { enter: ['minehead', 'builders'], fill: ['cliff', 'cliff'], gap: [0, 2] },
  harbour: { enter: ['warehouse2', 'powerhouse', 'lighthouse', 'lab', 'outfall'], fill: ['crane', 'warehouse', 'warehouse'], gap: [0, 4] },
  suburbs: { enter: ['house', 'library', 'pawnshop', 'pestcontrol', 'house', 'haunted'], fill: ['bungalow', 'bungalow'], gap: [0, 1] },
  downtown: { enter: ['office', 'bank', 'fireworks', 'arcade', 'cafe'], fill: ['skyscraper', 'skyscraper', 'tenement'], gap: [0, 0] },
};
/** the farm's buildings, standing apart (the countryside shows between them) */
export const FARM_BUILDINGS: readonly BuildingId[] = ['barn', 'farmhouse', 'windmill', 'silo', 'barn'];
