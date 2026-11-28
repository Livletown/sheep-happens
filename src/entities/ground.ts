/**
 * Ground state: the ground can't be dug, but it keeps a trace of everything that happens on it.
 * One cell per terrain sample (RES metres). Each layer is an independent 0..1 amount; layers
 * transform into each other instead of vanishing (ice melts to water, ash fertilises grass, ash +
 * water makes soapy lye, fire turns mycelium to ash...). Pure logic: no Rapier, no DOM.
 */
import { RES } from './terrain';

export const LITTER_MAX = 7;

/** Litter shapes (drawn small on the ground). */
export const L_CHIP = 0, L_SHARD = 1, L_WOOL = 2, L_FEATHER = 3, L_CASING = 4, L_CONFETTI = 5, L_BRASS = 6;

export type GroundLayer = 'scorch' | 'ash' | 'ember' | 'crater' | 'wet' | 'ice' | 'ink' | 'acid' | 'myc' | 'lush' | 'soap' | 'glass' | 'rubble' | 'powder' | 'blood';

export interface GroundEvents {
  /** cells where water hit ash this tick (lye -> soap bubbles) */
  soapy: number;
  /** cells where acid met ash (fizz) */
  fizz: number;
  /** morels popped up this tick */
  morels: number;
}

export class Ground {
  readonly n: number;
  readonly scorch: Float32Array;
  readonly ash: Float32Array;
  readonly ember: Float32Array;
  readonly crater: Float32Array;
  readonly wet: Float32Array;
  readonly ice: Float32Array;
  readonly ink: Float32Array;
  readonly acid: Float32Array;
  readonly myc: Float32Array;
  readonly lush: Float32Array;
  readonly soap: Float32Array;
  readonly glass: Float32Array;
  readonly rubble: Float32Array;
  /** what acid dissolved: a powder heap (sawdust, lime, rust, bone meal...), colour per cell */
  readonly powder: Float32Array;
  readonly powderCol: Uint16Array;
  /** blood: soaks in slowly and feeds the grass */
  readonly blood: Float32Array;
  readonly mycStrain: Uint8Array;
  readonly morels: Uint8Array;
  readonly litterCol: Uint16Array;
  readonly litterKind: Uint8Array;
  readonly litterN: Uint8Array;
  /** quantised visual state per cell; a change marks the cell dirty for the renderer */
  private key: Float64Array;
  readonly dirty: Uint8Array;
  dirtyAny = false;
  readonly ev: GroundEvents = { soapy: 0, fizz: 0, morels: 0 };

  constructor(cells: number) {
    this.n = cells;
    const f = () => new Float32Array(cells);
    this.scorch = f(); this.ash = f(); this.ember = f(); this.crater = f(); this.wet = f(); this.ice = f();
    this.ink = f(); this.acid = f(); this.myc = f(); this.lush = f(); this.soap = f(); this.glass = f(); this.rubble = f();
    this.powder = f(); this.blood = f();
    this.powderCol = new Uint16Array(cells);
    this.mycStrain = new Uint8Array(cells);
    this.morels = new Uint8Array(cells);
    this.litterCol = new Uint16Array(cells * LITTER_MAX);
    this.litterKind = new Uint8Array(cells * LITTER_MAX);
    this.litterN = new Uint8Array(cells);
    this.key = new Float64Array(cells);
    this.dirty = new Uint8Array(cells);
  }

  cell(x: number): number {
    const i = Math.floor(x / RES);
    return i < 0 ? 0 : i >= this.n ? this.n - 1 : i;
  }

  layer(l: GroundLayer): Float32Array {
    return this[l];
  }

  /** Add to a layer over [x0, x1] (soft edges), clamped to 0..max. */
  add(l: GroundLayer, x0: number, x1: number, amount: number, max = 1): void {
    const a = this[l];
    const i0 = this.cell(x0), i1 = this.cell(x1);
    const mid = (x0 + x1) / 2, hw = Math.max(RES, (x1 - x0) / 2);
    for (let i = i0; i <= i1; i++) {
      const cx = (i + 0.5) * RES;
      const fall = 1 - Math.min(1, Math.abs(cx - mid) / (hw + RES * 0.5)) * 0.6;
      const v = a[i]! + amount * fall;
      a[i] = v < 0 ? 0 : v > max ? max : v;
    }
  }

  /** Lay powder of a colour (palette index) over [x0, x1]: the cell shows the colour of what fell last in bulk. */
  addPowder(x0: number, x1: number, amount: number, col: number): void {
    const i0 = this.cell(x0), i1 = this.cell(x1);
    for (let i = i0; i <= i1; i++) {
      const cur = this.powder[i]!;
      if (amount >= cur * 0.3 || cur < 0.05) this.powderCol[i] = col;
      this.powder[i] = Math.min(1, cur + amount);
    }
  }

  /** Seed mycelium of a strain (a stronger strain already there resists). */
  addMyc(x0: number, x1: number, strain: number, amount: number): void {
    const i0 = this.cell(x0), i1 = this.cell(x1);
    for (let i = i0; i <= i1; i++) this.seedMycCell(i, strain, amount);
  }

  private seedMycCell(i: number, strain: number, amount: number): void {
    const cur = this.myc[i]!;
    if (cur > 0.02 && this.mycStrain[i] !== strain) {
      // two strains fight for the same soil
      const left = cur - amount;
      if (left >= 0) {
        this.myc[i] = left;
        return;
      }
      this.myc[i] = Math.min(1, -left);
      this.mycStrain[i] = strain;
      this.morels[i] = 0;
      return;
    }
    this.mycStrain[i] = strain;
    this.myc[i] = Math.min(1, cur + amount);
  }

  /** Lay a piece of litter (debris, wool, casings...). Full cells turn litter into rubble height. */
  deposit(x: number, col: number, kind: number): void {
    const i = this.cell(x);
    const n = this.litterN[i]!;
    if (n < LITTER_MAX) {
      this.litterCol[i * LITTER_MAX + n] = col;
      this.litterKind[i * LITTER_MAX + n] = kind;
      this.litterN[i] = n + 1;
    } else {
      // compact: the oldest piece becomes part of the rubble mound
      for (let k = 0; k < LITTER_MAX - 1; k++) {
        this.litterCol[i * LITTER_MAX + k] = this.litterCol[i * LITTER_MAX + k + 1]!;
        this.litterKind[i * LITTER_MAX + k] = this.litterKind[i * LITTER_MAX + k + 1]!;
      }
      this.litterCol[i * LITTER_MAX + LITTER_MAX - 1] = col;
      this.litterKind[i * LITTER_MAX + LITTER_MAX - 1] = kind;
      this.rubble[i] = Math.min(1, this.rubble[i]! + 0.04);
    }
  }

  /**
   * Remove the litter in [x0, x1] (an explosion kicks it up); calls `out` for each piece so the
   * caller can throw it as particles that land again elsewhere.
   */
  kickLitter(x0: number, x1: number, out: (x: number, col: number, kind: number) => void, max = 30): void {
    const i0 = this.cell(x0), i1 = this.cell(x1);
    let n = 0;
    for (let i = i0; i <= i1 && n < max; i++) {
      const c = this.litterN[i]!;
      for (let k = 0; k < c && n < max; k++, n++) out((i + 0.5) * RES, this.litterCol[i * LITTER_MAX + k]!, this.litterKind[i * LITTER_MAX + k]!);
      this.litterN[i] = 0;
    }
  }

  /**
   * An explosion at x: crater + scorch + embers, water flashes off, ice shatters, and the ash and
   * mycelium are blown outwards (moved, not deleted).
   */
  blast(x: number, radius: number, power: number, fire = true): void {
    const r = radius * 0.45;
    const i0 = this.cell(x - r), i1 = this.cell(x + r);
    const c = this.cell(x);
    let ashOut = 0, mycOut = 0;
    for (let i = i0; i <= i1; i++) {
      const d = Math.abs((i + 0.5) * RES - x) / Math.max(0.01, r);
      const f = Math.max(0, 1 - d) * Math.min(1.3, power);
      this.crater[i] = Math.min(1, this.crater[i]! + f * 0.7);
      this.scorch[i] = Math.min(1, this.scorch[i]! + f);
      if (fire) this.ember[i] = Math.min(1, this.ember[i]! + f * 0.6);
      this.wet[i] = Math.max(0, this.wet[i]! - f);
      this.ice[i] = Math.max(0, this.ice[i]! - f);
      const a = this.ash[i]! * f * 0.8;
      this.ash[i] = this.ash[i]! - a;
      ashOut += a;
      const m = this.myc[i]! * f * 0.6;
      this.myc[i] = this.myc[i]! - m;
      mycOut += m;
      if (f > 0.3) this.morels[i] = 0;
    }
    // what was blown away settles just outside the crater, half on each side
    const spread = Math.max(2, Math.round((r * 1.6) / RES));
    for (let k = 1; k <= spread; k++) {
      for (const s of [-1, 1]) {
        const j = c + s * (i1 - c + k);
        if (j < 0 || j >= this.n) continue;
        this.ash[j] = Math.min(1, this.ash[j]! + ashOut / (spread * 2));
        if (mycOut > 0.01) this.myc[j] = Math.min(1, this.myc[j]! + mycOut / (spread * 2));
      }
    }
  }

  /** 10 Hz lifecycle of every layer. */
  tick(dt: number): void {
    const ev = this.ev;
    ev.soapy = ev.fizz = ev.morels = 0;
    for (let i = 0; i < this.n; i++) {
      let wet = this.wet[i]!, ice = this.ice[i]!, ash = this.ash[i]!, ember = this.ember[i]!;
      // ice melts into water, water dries (soaks in)
      if (ice > 0) {
        const m = Math.min(ice, 0.01 * dt + ember * 0.3 * dt);
        ice -= m;
        wet += m * 0.9;
      }
      if (ember > 0) {
        // embers dry and scorch the ground, burn mycelium to ash, and evaporate water
        ember = Math.max(0, ember - (0.07 + wet * 0.8) * dt);
        this.scorch[i] = Math.min(1, this.scorch[i]! + ember * 0.2 * dt);
        if (this.myc[i]! > 0) {
          const b = Math.min(this.myc[i]!, ember * 0.5 * dt);
          this.myc[i] = this.myc[i]! - b;
          ash = Math.min(1, ash + b * 0.5);
          if (this.myc[i]! < 0.2) this.morels[i] = 0;
        }
        wet = Math.max(0, wet - ember * 0.5 * dt);
      }
      if (wet > 0) {
        // water on wood ash makes lye: soapy foam (and a very clean patch of ground)
        if (ash > 0.12 && wet > 0.12) {
          const s = Math.min(ash, wet, 0.08 * dt);
          ash -= s * 0.5;
          wet -= s * 0.3;
          this.soap[i] = Math.min(1, this.soap[i]! + s * 3);
          ev.soapy++;
        }
        wet = Math.max(0, wet - 0.004 * dt);
      }
      if (this.soap[i]! > 0) this.soap[i] = Math.max(0, this.soap[i]! - 0.012 * dt);
      // acid etches the ground (bare dirt) and is neutralised by ash
      let acid = this.acid[i]!;
      if (acid > 0) {
        if (ash > 0.05) {
          const k = Math.min(acid, ash, 0.2 * dt);
          acid -= k;
          ash -= k * 0.5;
          ev.fizz++;
        }
        this.scorch[i] = Math.min(1, this.scorch[i]! + acid * 0.05 * dt);
        acid = Math.max(0, acid - 0.018 * dt);
        this.myc[i] = Math.max(0, this.myc[i]! - acid * 0.2 * dt);
      }
      // blood soaks into the soil (faster when wet) and feeds the grass
      const bl = this.blood[i]!;
      if (bl > 0) {
        const s = Math.min(bl, (0.006 + wet * 0.04) * dt);
        this.blood[i] = bl - s;
        this.lush[i] = Math.min(1, this.lush[i]! + s * 1.5);
      }
      // powder compacts into the rubble mound over time (water speeds it up)
      const pw = this.powder[i]!;
      if (pw > 0.3) {
        const s = Math.min(pw - 0.3, (0.002 + wet * 0.01) * dt);
        this.powder[i] = pw - s;
        this.rubble[i] = Math.min(1, this.rubble[i]! + s * 0.5);
      }
      // ash is fertiliser: lush grass grows back through it
      if (ash > 0) {
        const t = Math.min(ash, 0.003 * dt);
        ash -= t;
        this.lush[i] = Math.min(1, this.lush[i]! + t * 4);
      }
      const lush = this.lush[i]!;
      if (lush > 0 && this.scorch[i]! > 0 && ember <= 0.01) this.scorch[i] = Math.max(0, this.scorch[i]! - lush * 0.02 * dt);
      // mycelium grows (much faster in ash: morels after a fire) and creeps to the neighbours
      let myc = this.myc[i]!;
      if (myc > 0.02 && ember < 0.05) {
        const boost = 1 + ash * 4 + lush * 2;
        myc = Math.min(1, myc + 0.006 * boost * dt);
        if (myc > 0.45) {
          const s = 0.012 * dt * boost;
          if (i > 0 && this.myc[i - 1]! < myc - 0.3) this.seedMycCell(i - 1, this.mycStrain[i]!, s);
          if (i < this.n - 1 && this.myc[i + 1]! < myc - 0.3) this.seedMycCell(i + 1, this.mycStrain[i]!, s);
        }
        if (myc > 0.6 && (ash > 0.08 || lush > 0.25) && this.morels[i] === 0) {
          this.morels[i] = 1 + ((i * 7) % 3);
          ev.morels++;
        }
      }
      this.wet[i] = wet;
      this.ice[i] = ice;
      this.ash[i] = ash;
      this.ember[i] = ember;
      this.acid[i] = acid;
      this.myc[i] = myc;
      this.updateKey(i);
    }
  }

  private updateKey(i: number): void {
    const q = (x: number) => (x < 0.04 ? 0 : x < 0.25 ? 1 : x < 0.5 ? 2 : x < 0.75 ? 3 : 4);
    const k =
      q(this.scorch[i]!) + 5 * (q(this.ash[i]!) + 5 * (q(this.crater[i]!) + 5 * (q(this.wet[i]!) + 5 * (q(this.ice[i]!) + 5 * (q(this.ink[i]!) +
      5 * (q(this.acid[i]!) + 5 * (q(this.myc[i]!) + 5 * (q(this.lush[i]!) + 5 * (q(this.soap[i]!) + 5 * (q(this.glass[i]!) +
      5 * (q(this.rubble[i]!) + 5 * (this.litterN[i]! + 8 * (this.morels[i]! + 4 * (this.mycStrain[i]! + 6 * (q(this.powder[i]!) + 5 * q(this.blood[i]!))))))))))))))));
    if (k !== this.key[i]) {
      this.key[i] = k;
      this.dirty[i] = 1;
      this.dirtyAny = true;
    }
  }

  /** Mark everything for redraw (e.g. after a test pokes layers directly). */
  touchAll(): void {
    for (let i = 0; i < this.n; i++) this.updateKey(i);
  }

  /** Total of a layer (tests / conservation checks). */
  total(l: GroundLayer): number {
    const a = this[l];
    let s = 0;
    for (let i = 0; i < this.n; i++) s += a[i]!;
    return s;
  }

  litterCount(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.litterN[i]!;
    return s;
  }
}
