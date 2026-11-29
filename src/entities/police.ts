/**
 * Wanted level: destruction adds "crime"; past thresholds you get stars and the police come.
 * When nothing chaotic happens for a few seconds the alert slowly drains (about one star every
 * 8-15 s). Small things (a plank breaking in a fire that is already burning) add crime but don't
 * count as "chaos", so a smouldering ruin doesn't keep the police on alert forever.
 * Pure logic (tested headless).
 */
/**
 * One star is easy; five means burning the city down (a burning building is a big crime, see
 * CRIME.buildingFire / buildingBurnt). Crime only counts when someone SEES it (Game.crime).
 */
export const WANTED_AT = [10, 70, 220, 520, 750] as const;
/** the fifth star also comes at once after this many policemen killed, or this many buildings burnt out */
export const ARMY_COPS = 15;
export const ARMY_BURNT = 6;
export const CRIME_MAX = 1500;
export const CALM_DELAY = 10;
/** crime added in one go from this much on counts as chaos (resets the calm timer) */
export const CHAOS_CRIME = 1;
/** decay per second once calm: base + share of the current crime */
export const CALM_BASE = 0.6;
export const CALM_SHARE = 0.01;
/** out of sight: the drain starts after HIDE_DELAY and runs HIDE_MUL times faster */
export const HIDE_DELAY = 5;
export const HIDE_MUL = 1.6;

/** What adds how much crime. */
export const CRIME = {
  explosion: 3,
  breakObj: 0.35,
  death: 10,
  hurtCop: 12,
  killCop: 25,
  shot: 4,
  /** every shot the wizard fires (seen or heard nearby) */
  gunfire: 1.5,
  /** the tiny nuclear bomb */
  nuke: 400,
  /** a building catching fire / burnt out (seen) */
  buildingFire: 40,
  buildingBurnt: 80,
  /** escaping from prison */
  escape: 15,
} as const;

export class Wanted {
  crime = 0;
  stars = 0;
  calmT = 0;
  /** seconds since the star count last went up (HUD flash) */
  flashT = 99;
  /** the wizard is hiding inside a building: the heat drops much faster */
  hiding = false;

  add(n: number): void {
    this.crime = Math.min(CRIME_MAX, this.crime + n);
    if (n >= CHAOS_CRIME) this.calmT = 0;
    this.refresh();
  }

  /** Lose interest (the wizard died): keep only this share of the crime. */
  forgive(keep: number): void {
    this.crime *= keep;
    this.refresh();
  }

  update(dt: number): void {
    this.calmT += dt;
    this.flashT += dt;
    if (this.calmT > (this.hiding ? HIDE_DELAY : CALM_DELAY) && this.crime > 0) {
      this.crime = Math.max(0, this.crime - (CALM_BASE + this.crime * CALM_SHARE) * (this.hiding ? HIDE_MUL : 1) * dt);
      this.refresh();
    }
  }

  private refresh(): void {
    let s = 0;
    for (const t of WANTED_AT) if (this.crime >= t) s++;
    if (s !== this.stars) this.flashT = 0;
    this.stars = s;
  }

  /** How many officers should be on the map. */
  get copsWanted(): number {
    return [0, 1, 3, 5, 8, 10][this.stars] ?? 10;
  }
}
