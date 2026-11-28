/**
 * Material table. `strength` is the velocity change (m/s) a single impulse must
 * cause in the body to break it (scale-independent).
 */
export type MaterialId = 'wood' | 'stone' | 'metal' | 'glass' | 'hay' | 'tnt' | 'flesh' | 'ice' | 'mushroom' | 'rotwood' | 'amadou' | 'husk' | 'charcoal' | 'carbody' | 'plastic' | 'leaves' | 'castiron' | 'porcelain' | 'fruit' | 'rubber' | 'paper';

export interface Material {
  id: MaterialId;
  density: number;
  strength: number;
  friction: number;
  restitution: number;
  flammability: number; // 0..1
  organic: boolean;
  conductive: boolean;
  acidResist: number; // 0..1 (1 = immune)
  burnTime: number; // seconds of fuel at full fire before charring (0 = never burns)
  minPieces: number;
  maxPieces: number;
  palette: readonly string[];
  outline: string;
  debris: string;
  /** what acid leaves of it: a powder of this colour (nothing just vanishes) */
  powder: string;
  sound: 'wood' | 'glass' | 'stone' | 'metal' | 'soft';
}

export const MATERIALS: Record<MaterialId, Material> = {
  wood: { id: 'wood', density: 1.0, strength: 9, friction: 0.7, restitution: 0.1, flammability: 0.8, organic: true, conductive: false, acidResist: 0.1, burnTime: 7, minPieces: 2, maxPieces: 4, palette: ['#c98b4f', '#b97a40', '#d69a5c'], outline: '#6b3f1d', debris: '#a86c35', powder: '#d2b48a', sound: 'wood' },
  stone: { id: 'stone', density: 2.4, strength: 13, friction: 0.8, restitution: 0.05, flammability: 0, organic: false, conductive: false, acidResist: 0.4, burnTime: 0, minPieces: 2, maxPieces: 4, palette: ['#9aa0a8', '#8a9098', '#a7adb4'], outline: '#4e535a', debris: '#7d838b', powder: '#e0dcd2', sound: 'stone' },
  metal: { id: 'metal', density: 3.6, strength: 22, friction: 0.45, restitution: 0.15, flammability: 0, organic: false, conductive: true, acidResist: 0.2, burnTime: 0, minPieces: 2, maxPieces: 3, palette: ['#7f9bb0', '#6f8ba0', '#8daabf'], outline: '#34485a', debris: '#5f7a8e', powder: '#a0522d', sound: 'metal' },
  glass: { id: 'glass', density: 1.6, strength: 4.5, friction: 0.3, restitution: 0.1, flammability: 0, organic: false, conductive: false, acidResist: 1, burnTime: 0, minPieces: 3, maxPieces: 5, palette: ['#bfe8f2', '#aee0ee', '#cdf0f7'], outline: '#5d9fb3', debris: '#d7f4fa', powder: '#e8f6fb', sound: 'glass' },
  hay: { id: 'hay', density: 0.45, strength: 8, friction: 0.9, restitution: 0.05, flammability: 1, organic: true, conductive: false, acidResist: 0, burnTime: 3.5, minPieces: 2, maxPieces: 4, palette: ['#e8c651', '#dcb840', '#f0d266'], outline: '#9b7a18', debris: '#e3c24d', powder: '#dcc47a', sound: 'soft' },
  tnt: { id: 'tnt', density: 1.3, strength: 11, friction: 0.6, restitution: 0.1, flammability: 1, organic: false, conductive: true, acidResist: 0.2, burnTime: 1, minPieces: 2, maxPieces: 3, palette: ['#d6423a'], outline: '#7a1c17', debris: '#b0332c', powder: '#c9574e', sound: 'wood' },
  flesh: { id: 'flesh', density: 1.0, strength: 999, friction: 0.6, restitution: 0.1, flammability: 0.45, organic: true, conductive: true, acidResist: 0, burnTime: 0, minPieces: 2, maxPieces: 2, palette: ['#ffffff'], outline: '#333333', debris: '#ffffff', powder: '#efe6d6', sound: 'soft' },
  ice: { id: 'ice', density: 0.9, strength: 3, friction: 0.03, restitution: 0.05, flammability: 0, organic: false, conductive: false, acidResist: 0.3, burnTime: 0, minPieces: 4, maxPieces: 5, palette: ['#d4f1ff', '#c4eaff'], outline: '#ffffff', debris: '#e8f8ff', powder: '#e8f8ff', sound: 'glass' },
  mushroom: { id: 'mushroom', density: 0.5, strength: 7, friction: 0.8, restitution: 0.35, flammability: 0.6, organic: true, conductive: false, acidResist: 0, burnTime: 5, minPieces: 2, maxPieces: 4, palette: ['#e2453c'], outline: '#7d1f19', debris: '#f4e6d2', powder: '#efe2cc', sound: 'soft' },
  // what things turn into (nothing disappears): rotten wood from mérule/armillaire, tinder brackets, fungal husks
  rotwood: { id: 'rotwood', density: 0.55, strength: 2.2, friction: 0.9, restitution: 0.02, flammability: 0.7, organic: true, conductive: false, acidResist: 0, burnTime: 3, minPieces: 2, maxPieces: 4, palette: ['#7a4a26', '#6b3f1f', '#86552c'], outline: '#3d220f', debris: '#5c3a1e', powder: '#6b4a2e', sound: 'soft' },
  amadou: { id: 'amadou', density: 0.35, strength: 6, friction: 0.8, restitution: 0.1, flammability: 1, organic: true, conductive: false, acidResist: 0, burnTime: 14, minPieces: 2, maxPieces: 3, palette: ['#9a7b5c', '#8c6d4f'], outline: '#4d3826', debris: '#7a5f45', powder: '#a88a6a', sound: 'soft' },
  // charcoal: what charred wood cracks into; it smoulders on and crumbles to ash
  charcoal: { id: 'charcoal', density: 0.35, strength: 3, friction: 0.8, restitution: 0.05, flammability: 0.2, organic: true, conductive: true, acidResist: 0.3, burnTime: 4, minPieces: 2, maxPieces: 3, palette: ['#2e2a28', '#3a3431'], outline: '#141110', debris: '#2b2624', powder: '#3b3634', sound: 'soft' },
  // the town: car bodies (painted steel), plastic bins, bushes, cast-iron fire hydrants
  carbody: { id: 'carbody', density: 1.6, strength: 15, friction: 0.6, restitution: 0.15, flammability: 0, organic: false, conductive: true, acidResist: 0.25, burnTime: 0, minPieces: 2, maxPieces: 3, palette: ['#d64541', '#3b7dd8', '#f2c14e', '#4caf72', '#e8e8e8', '#7d5ba6'], outline: '#2b2622', debris: '#8a8f96', powder: '#a0522d', sound: 'metal' },
  plastic: { id: 'plastic', density: 0.5, strength: 5, friction: 0.6, restitution: 0.25, flammability: 0.55, organic: false, conductive: false, acidResist: 0.4, burnTime: 5, minPieces: 2, maxPieces: 3, palette: ['#2f7d4a', '#3b5f8a', '#5a5f66'], outline: '#1f2a24', debris: '#3a4a40', powder: '#9aa39c', sound: 'soft' },
  leaves: { id: 'leaves', density: 0.25, strength: 7, friction: 0.9, restitution: 0.05, flammability: 0.9, organic: true, conductive: false, acidResist: 0, burnTime: 3, minPieces: 2, maxPieces: 4, palette: ['#4f8f3a', '#5d9e45', '#447f33'], outline: '#2b4a22', debris: '#5d9e45', powder: '#6b7a3a', sound: 'soft' },
  castiron: { id: 'castiron', density: 3.2, strength: 7, friction: 0.6, restitution: 0.1, flammability: 0, organic: false, conductive: true, acidResist: 0.2, burnTime: 0, minPieces: 2, maxPieces: 3, palette: ['#c0392b'], outline: '#5a1a14', debris: '#7a2a22', powder: '#a0522d', sound: 'metal' },
  porcelain: { id: 'porcelain', density: 2.0, strength: 5, friction: 0.4, restitution: 0.1, flammability: 0, organic: false, conductive: false, acidResist: 0.8, burnTime: 0, minPieces: 3, maxPieces: 4, palette: ['#f4f4f0'], outline: '#8a8f96', debris: '#ffffff', powder: '#f4f4f0', sound: 'glass' },
  fruit: { id: 'fruit', density: 0.9, strength: 4, friction: 0.7, restitution: 0.15, flammability: 0.1, organic: true, conductive: true, acidResist: 0, burnTime: 2, minPieces: 2, maxPieces: 3, palette: ['#3f8a3a', '#4c9a40'], outline: '#1f4a1c', debris: '#e2483c', powder: '#b8423a', sound: 'soft' },
  // toys and junk: bouncy rubber, flimsy paper
  rubber: { id: 'rubber', density: 0.3, strength: 6, friction: 0.8, restitution: 0.65, flammability: 0.6, organic: false, conductive: false, acidResist: 0.3, burnTime: 4, minPieces: 2, maxPieces: 3, palette: ['#ffd84a'], outline: '#6b4a1a', debris: '#ffd84a', powder: '#e8d28a', sound: 'soft' },
  paper: { id: 'paper', density: 0.4, strength: 3, friction: 0.7, restitution: 0.05, flammability: 1, organic: true, conductive: false, acidResist: 0, burnTime: 2, minPieces: 2, maxPieces: 3, palette: ['#e9dcc0', '#c9a15a', '#7a3a8a', '#3b6ea5'], outline: '#4a3a2a', debris: '#efe6d0', powder: '#d8ccb0', sound: 'soft' },
  husk: { id: 'husk', density: 0.4, strength: 3, friction: 0.7, restitution: 0.05, flammability: 0.8, organic: true, conductive: false, acidResist: 0, burnTime: 3, minPieces: 3, maxPieces: 4, palette: ['#d9c79a', '#cdb98a'], outline: '#6b5a3a', debris: '#c2ad7c', powder: '#d9c79a', sound: 'soft' },
};

export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];
