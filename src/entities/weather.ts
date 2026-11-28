/**
 * Weather: now and then a rain shower rolls in (wets things outdoors, slowly puts out fires,
 * soaks the ground so mushrooms love it); at night a shower can be a thunderstorm, with lightning
 * striking the street now and then (never right on the wizard).
 */
import { WET, ELEC, FIRE } from '../data/effects';
import { addEffect } from '../effects/tick';
import { roomAt } from '../core/world';
import { Rng } from '../core/rng';
import type { Game } from '../game';

/** dry spells and showers (s) */
export const DRY_T: [number, number] = [100, 220];
export const RAIN_T: [number, number] = [35, 75];
/** how far around the wizard the rain acts (m) */
export const RAIN_R = 40;

export class Weather {
  /** current rain intensity 0..1 (eases toward `target`) */
  rain = 0;
  target = 0;
  storm = false;
  /** showers come and go on their own */
  auto = true;
  private nextT: number;
  private strikeT = 8;
  strikes = 0;
  /** lightning flash for the renderer */
  flash = 0;

  /** its own random numbers (the weather must not change how the world is generated) */
  private readonly R: Rng;

  constructor(private g: Game) {
    this.R = new Rng((g.seed ^ 0x5eed) >>> 0);
    this.nextT = this.R.range(DRY_T[0], DRY_T[1]);
  }

  /** Start (or stop) a shower now (tests, debugging). */
  set(rain: number, storm = false, t = 60): void {
    this.target = rain;
    this.storm = storm && rain > 0;
    this.nextT = t;
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g, R = this.R;
    if (this.auto || this.target > 0) this.nextT -= dt;
    if (this.nextT <= 0) {
      if (this.target > 0) {
        this.target = 0;
        this.storm = false;
        this.nextT = R.range(DRY_T[0], DRY_T[1]);
      } else if (this.auto) {
        this.target = R.range(0.5, 1);
        this.storm = g.daylight < 0.4 && R.chance(0.6);
        this.nextT = R.range(RAIN_T[0], RAIN_T[1]);
        if (roomAt(g.player.x) < 0) g.popups.add(this.storm ? 'A storm is coming...' : 'It starts to rain.', g.player.x, g.player.y + 2.4, '#cfe3ec', 0.6, 2, 'weather');
      }
    }
    this.rain += (this.target - this.rain) * Math.min(1, dt * 0.15);
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.rain < 0.15) return;
    const p = g.player, k = this.rain;
    // the rain wets what is outside (not in the buildings), and slowly beats fires down
    for (const o of g.objs) {
      if (!o.alive || Math.abs(o.x - p.x) > RAIN_R || roomAt(o.x) >= 0) continue;
      if (R.chance(0.3)) addEffect(o.fx, o.mat, WET, 0.03 * k);
      if (o.fx.v[FIRE]! > 0) o.fx.v[FIRE] = Math.max(0, o.fx.v[FIRE]! - 0.01 * k);
    }
    g.ground.add('wet', p.x - RAIN_R, p.x + RAIN_R, 0.004 * k);
    for (const it of g.backdrop.items) {
      if (Math.abs(it.x - p.x) > RAIN_R) continue;
      it.wet = Math.min(1, it.wet + 0.004 * k);
      if (it.fire > 0) it.fire = Math.max(0, it.fire - 0.004 * k);
    }
    if (roomAt(p.x) < 0 && !g.vehicle.driving && !g.stealth.bin) {
      p.fx.v[WET] = Math.min(1, p.fx.v[WET]! + 0.05 * k);
      if (p.burning && p.fx.v[WET]! > 0.35) p.extinguish();
    }
    // thunderstorm: lightning strikes the street
    if (this.storm && roomAt(p.x) < 0) {
      this.strikeT -= dt;
      if (this.strikeT <= 0) {
        this.strikeT = R.range(12, 30);
        const x = p.x + (R.chance(0.5) ? -1 : 1) * R.range(9, 20);
        g.spawnZone(ELEC, x, g.terrain.groundAt(x) + 0.6, 5);
        this.flash = 1;
        this.strikes++;
        g.sound('zap', x, 1);
        g.sound('explosion', x, 0.4);
      }
    }
  }
}
