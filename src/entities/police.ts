/**
 * Wanted level: destruction adds "crime"; past thresholds you get stars and the police come.
 * Lie low for a few seconds and it drops again. Pure logic (tested headless).
 */
export const WANTED_AT = [10, 35, 80, 150, 250] as const;
export const CALM_DELAY = 5;

/** What adds how much crime. */
export const CRIME = {
  explosion: 3,
  breakObj: 0.35,
  death: 5,
  hurtCop: 12,
  killCop: 25,
  shot: 0.3,
} as const;

export class Wanted {
  crime = 0;
  stars = 0;
  calmT = 0;
  /** seconds since the star count last went up (HUD flash) */
  flashT = 99;

  add(n: number): void {
    this.crime = Math.min(400, this.crime + n);
    this.calmT = 0;
    this.refresh();
  }

  update(dt: number): void {
    this.calmT += dt;
    this.flashT += dt;
    if (this.calmT > CALM_DELAY && this.crime > 0) {
      this.crime = Math.max(0, this.crime - (2.5 + this.crime * 0.1) * dt);
      this.refresh();
    }
  }

  private refresh(): void {
    let s = 0;
    for (const t of WANTED_AT) if (this.crime >= t) s++;
    if (s > this.stars) this.flashT = 0;
    this.stars = s;
  }

  /** How many officers should be on the map. */
  get copsWanted(): number {
    return this.stars === 0 ? 0 : Math.min(6, this.stars + (this.stars >= 4 ? 1 : 0));
  }
}
