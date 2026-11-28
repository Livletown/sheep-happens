/**
 * Chaos bot: random but seeded player behaviour driving the same game APIs the touch input uses
 * (aim/release, hammer taps, grab/move/fling, movement, jumps, tool and potion switching).
 * Used by the headless soak test and the in-browser performance test.
 */
import { Rng } from '../core/rng';
import { ARENA_W } from '../core/config';
import type { Game } from '../game';
import { POTIONS, WEAPONS, type ToolId } from '../data/tools';

export class ChaosBot {
  private rng: Rng;
  private moveT = 0;
  private actT = 0;
  private grabT = 0;
  private aimT = -1;
  private fireT = -1;
  private fx = 0;
  private fy = 0;
  actions = 0;

  private waveT = 0;
  private mx = 0;
  private jump = false;

  /** `heavy`: also drops a wave of crates and TNT near the player every few seconds. */
  constructor(seed: number, readonly intensity = 1, readonly heavy = false) {
    this.rng = new Rng(seed ^ 0xb07);
  }

  /** Call once per fixed step (dt = 1/60). */
  /** seconds spent in prison (the bot walks out after a while so the soak keeps the chaos going) */
  private jailT = 0;

  update(g: Game, dt: number): void {
    const R = this.rng;
    if (g.prison.inside) {
      this.jailT += dt;
      if (this.jailT > 8) {
        this.jailT = 0;
        g.prison.escape();
      }
      return;
    }
    if (this.heavy) {
      this.waveT -= dt;
      if (this.waveT <= 0) {
        this.waveT = 4;
        for (let i = 0; i < 18; i++) {
          const x = Math.min(ARENA_W - 3, Math.max(3, g.player.x + R.range(-9, 9)));
          const s = R.range(0.4, 0.8), h = s / 2;
          const k = R.next();
          const mat = k < 0.15 ? 'tnt' : k < 0.4 ? 'glass' : 'wood';
          g.createObj(mat, [-h, -h, h, -h, h, h, -h, h], x, g.terrain.groundAt(x) + 3 + R.range(0, 4), 0, mat === 'tnt' ? 'tnt' : 'crate');
        }
      }
    }
    this.moveT -= dt;
    if (this.moveT <= 0) {
      this.moveT = R.range(0.6, 2.5);
      const r = R.next();
      this.mx = r < 0.35 ? -1 : r < 0.7 ? 1 : r < 0.85 ? R.range(-0.5, 0.5) : 0;
      if (g.player.x < 6) this.mx = 1;
      if (g.player.x > ARENA_W - 6) this.mx = -1;
    }
    this.jump = R.chance(dt * 1.2) ? true : this.jump && R.chance(0.9);
    g.input.moveX = this.mx;
    g.input.jump = this.jump;

    // a throw in progress: aim for a while then release
    if (this.aimT >= 0) {
      this.aimT -= dt;
      if (this.aimT < 0) {
        g.aimRelease();
        this.actions++;
      } else {
        g.aimMove(g.aimX + R.range(-0.05, 0.05), g.aimY + R.range(-0.05, 0.05));
      }
      return;
    }
    // a trigger held: keep firing at a (wobbling) target, then let go
    if (this.fireT >= 0) {
      this.fireT -= dt;
      this.fx += R.range(-0.1, 0.1);
      this.fy += R.range(-0.08, 0.08);
      g.triggerMove(this.fx, this.fy);
      if (this.fireT < 0) {
        g.triggerUp();
        this.actions++;
      }
      return;
    }
    // a grab in progress: drag around, then fling
    if (g.grab) {
      this.grabT -= dt;
      g.grabMove(g.grab.tx + R.range(-0.25, 0.25), g.grab.ty + R.range(-0.1, 0.3));
      if (this.grabT <= 0) {
        g.grabEnd(R.range(-30, 30), R.range(-5, 30));
        this.actions++;
      }
      return;
    }

    this.actT -= dt * this.intensity;
    if (this.actT > 0) return;
    this.actT = R.range(0.2, 0.7);
    const r = R.next();
    let tool: ToolId;
    if (r < 0.25) tool = 'bomb';
    else if (r < 0.55) tool = 'potion';
    else if (r < 0.65) tool = 'hammer';
    else if (r < 0.75) tool = 'hand';
    else tool = 'weapon';
    if (g.tool !== tool) g.setTool(tool);
    if (tool === 'potion') g.potion = R.int(0, POTIONS.length - 1);
    if (tool === 'weapon') {
      g.weapons.weapon = R.int(0, WEAPONS.length - 1);
      this.fx = g.player.x + R.range(-8, 8);
      this.fy = g.player.y + R.range(-1, 3);
      g.triggerDown(this.fx, this.fy);
      this.fireT = R.range(0.1, 1.2);
      return;
    }
    const px = g.player.x, py = g.player.y;
    if (tool === 'bomb' || tool === 'potion') {
      // drag vector in metres (what the touch layer would produce)
      g.aimStart();
      g.aimMove(R.range(-4.5, 4.5), R.range(0.5, 4.5));
      this.aimT = R.range(0.05, 0.3);
    } else if (tool === 'hammer') {
      g.hammer(px + R.range(-3, 3), py + R.range(-1, 1.5));
      this.actions++;
    } else {
      // grab something near the player (or empty air)
      let tx = px + R.range(-6, 6), ty = py + R.range(-1, 3);
      if (g.objs.length > 0 && R.chance(0.7)) {
        const o = g.objs[Math.floor(R.next() * g.objs.length)]!;
        if (Math.abs(o.x - px) < 12) {
          tx = o.x;
          ty = o.y;
        }
      }
      if (g.grabStart(tx, ty)) this.grabT = R.range(0.3, 1.2);
    }
  }
}
