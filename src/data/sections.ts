/**
 * The world is a long street through seven places. Each section has its own ground, scenery,
 * structures, things lying around and people. The street is 800 m long (5x the old one); a
 * section's physics objects and people are only created when the wizard comes near it, and saved
 * away (not lost) when he is far.
 */
import type { StructureKind } from '../entities/structures';
import type { CreatureType } from '../entities/types';

export type GroundKind = 'asphalt' | 'grass' | 'forest' | 'rock' | 'concrete' | 'lawn';
export type SectionId = 'town' | 'farm' | 'forest' | 'mine' | 'harbour' | 'suburbs' | 'downtown';

export interface SectionDef {
  id: SectionId;
  name: string;
  x0: number;
  x1: number;
  ground: GroundKind;
  /** hill height multiplier (paved places are gentle) */
  hills: number;
  /** raised ledges in it */
  ledges: number;
  /** structures that are always there, and how many extras from `extras` */
  sites: StructureKind[];
  extras: StructureKind[];
  nExtras: number;
  /** single things scattered on flat spots (see game.scatterThing) */
  scatter: string[];
  nScatter: number;
  /** who lives here */
  people: CreatureType[];
  nPeople: number;
}

export const SECTIONS: readonly SectionDef[] = [
  {
    id: 'town', name: 'Old Town', x0: 0, x1: 100, ground: 'asphalt', hills: 0.35, ledges: 0,
    sites: ['car', 'bins', 'bushes', 'booth', 'car'], extras: ['car', 'bins', 'bushes'], nExtras: 1,
    scatter: ['hydrant', 'hydrant', 'bin', 'bin', 'gnome', 'cone', 'cone', 'vending'], nScatter: 7,
    people: ['villager', 'villager', 'villager', 'chicken'], nPeople: 6,
  },
  {
    id: 'farm', name: 'The Farm', x0: 100, x1: 160, ground: 'grass', hills: 1, ledges: 2,
    sites: ['hut', 'tower', 'greenhouse', 'shed', 'hay', 'freezer'], extras: ['fence', 'crates', 'melons'], nExtras: 1,
    scatter: ['crate', 'melon'], nScatter: 2,
    people: ['sheep', 'sheep', 'cow', 'chicken'], nPeople: 6,
  },
  {
    id: 'forest', name: 'Whispering Woods', x0: 160, x1: 290, ground: 'forest', hills: 1.2, ledges: 1,
    sites: ['hut', 'logpile', 'hive', 'swordstone', 'boulders', 'logpile', 'hive'], extras: ['boulders', 'logpile', 'crates'], nExtras: 2,
    scatter: ['log', 'boulder', 'hive'], nScatter: 4,
    people: ['sheep', 'chicken', 'villager', 'cow'], nPeople: 5,
  },
  {
    id: 'mine', name: 'Grumbling Mine', x0: 290, x1: 390, ground: 'rock', hills: 1.5, ledges: 3,
    sites: ['minecart', 'explosives', 'boulders', 'minecart', 'quarry'], extras: ['explosives', 'boulders', 'gastanks'], nExtras: 1,
    scatter: ['boulder', 'gas', 'fuel', 'ammobox'], nScatter: 4,
    people: ['villager', 'villager', 'chicken'], nPeople: 4,
  },
  {
    id: 'harbour', name: 'Rusty Harbour', x0: 390, x1: 520, ground: 'concrete', hills: 0.15, ledges: 0,
    sites: ['containers', 'gastanks', 'fuel', 'containers', 'toilets', 'crates'], extras: ['containers', 'fuel', 'gastanks'], nExtras: 2,
    scatter: ['fuel', 'gas', 'crate', 'toilet', 'duck', 'duck', 'vending', 'extinguisher', 'ammobox'], nScatter: 8,
    people: ['villager', 'villager', 'villager'], nPeople: 5,
  },
  {
    id: 'suburbs', name: 'Sleepy Suburbs', x0: 520, x1: 650, ground: 'lawn', hills: 0.4, ledges: 0,
    sites: ['garden', 'car', 'garden', 'piano', 'bins', 'garden'], extras: ['car', 'bushes', 'melons'], nExtras: 2,
    scatter: ['gnome', 'gnome', 'bin', 'hydrant', 'melon', 'flamingo', 'flamingo', 'pinata', 'gnome'], nScatter: 8,
    people: ['villager', 'villager', 'chicken', 'villager'], nPeople: 6,
  },
  {
    id: 'downtown', name: 'Downtown', x0: 650, x1: 800, ground: 'asphalt', hills: 0.2, ledges: 0,
    sites: ['car', 'atms', 'booth', 'statue', 'car', 'bins', 'melons'], extras: ['car', 'atms', 'bushes'], nExtras: 2,
    scatter: ['hydrant', 'atm', 'bin', 'hydrant', 'cone', 'vending', 'extinguisher'], nScatter: 6,
    people: ['villager', 'villager', 'villager', 'villager'], nPeople: 7,
  },
];

export function sectionAt(x: number): SectionDef {
  for (const s of SECTIONS) if (x < s.x1) return s;
  return SECTIONS[SECTIONS.length - 1]!;
}

/** Paved grounds (no grass, no earth showing). */
export function pavedAt(x: number): boolean {
  const g = sectionAt(x).ground;
  return g === 'asphalt' || g === 'concrete';
}
