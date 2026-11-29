/**
 * The story: the Mycelium (the mushroom network under the town) whispers to the wizard. Chapters
 * unlock as he does things (CHAPTERS: a condition each) and are kept in the journal (menu).
 * Named characters (room NPCs with `talk`) say their lines one by one when he walks up to them.
 */
import { roomAt, sameRegion } from '../core/world';
import { BUILDINGS, underground } from '../data/buildings';
import { ARMY_COPS, ARMY_BURNT, WANTED_AT } from './police';
import type { Game } from '../game';

export interface Chapter {
  id: string;
  title: string;
  text: string;
  /** shown in the journal while it is locked */
  hint: string;
  when: (g: Game, s: Story) => boolean;
}

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'spores', title: 'Spores', hint: '',
    text: "You wake up in a ring of mushrooms. Under your feet, something whispers: 'They paved our forest. They built their little town right on top of us. Make it soil again, wizard.' It is the Mycelium. It is not asking.",
    when: () => true,
  },
  {
    id: 'gift', title: 'Gifts', hint: 'Find something.',
    text: "Your first find. The Mycelium hums with pleasure: 'Everything they make can be unmade. Find more. Find everything.'",
    when: (g, s) => s.isUnlocked('spores') && g.inv.count >= 1,
  },
  {
    id: 'wanted', title: 'Wanted', hint: 'Get noticed.',
    text: "Someone saw you. Somewhere a police radio crackles. The Mycelium chuckles: 'Let them come. Their boots rot like everything else.'",
    when: (_g, s) => s.maxStars >= 1,
  },
  {
    id: 'deep', title: 'Under the Town', hint: 'Go underground.',
    text: "Underground the whispering is louder. Roots, pipes and tunnels: this is the Mycelium's real kingdom. 'Down here, we still remember the old forest.'",
    when: (_g, s) => s.wentUnder,
  },
  {
    id: 'ashes', title: 'Ashes to Lawn', hint: 'Burn a building down.',
    text: "A whole building, burnt out. Ash falls like snow, and next spring grass will grow in it. 'Good. Nothing is lost. Everything changes.'",
    when: (_g, s) => s.burnt >= 1,
  },
  {
    id: 'jail', title: 'Jailbird', hint: 'Get caught.',
    text: 'They caught you. The cell smells of old soup and regret. But there is always a key, and keys can fly.',
    when: (g) => g.prison.arrests >= 1,
  },
  {
    id: 'escape', title: 'The Great Escape', hint: 'Get out.',
    text: "Out! The Mycelium is impressed: 'Not even concrete holds a spore for long.'",
    when: (g) => g.prison.escapes >= 1,
  },
  {
    id: 'curious', title: 'Curiouser', hint: 'Find three secrets.',
    text: "Three secrets. The Mycelium whispers: 'The town hides more than it shows. So do you.'",
    when: (g) => g.fun.secrets.size >= 3,
  },
  {
    id: 'wanderer', title: 'Wanderer', hint: 'Walk everywhere.',
    text: 'From the Old Town to Downtown, you have walked every place. The Mycelium has roots under all of them. So do you, now.',
    when: (g) => g.sections.generated.size >= 7,
  },
  {
    id: 'enemy', title: 'Public Enemy', hint: 'Be the most wanted.',
    text: "Five stars. The whole town is hunting you. The Mycelium is delighted: 'Now they are listening.'",
    when: (_g, s) => s.maxStars >= 5,
  },
  {
    id: 'cloud', title: 'The Mushroom Cloud', hint: '...',
    text: "A mushroom of fire rises over the town. For the first time, the Mycelium is silent. Then: '...We approve of the shape.'",
    when: (g) => g.nukes >= 1,
  },
  {
    id: 'soil', title: 'Soil', hint: 'Burn a lot of buildings.',
    text: "Eight buildings in ashes, and the forest is coming back through the cracks. The Mycelium sings. 'This is not the end, wizard. Nothing ever ends. It only rots, and grows again.'",
    when: (_g, s) => s.burnt >= 8,
  },
];

export class Story {
  readonly unlocked: string[] = [];
  maxStars = 0;
  wentUnder = false;
  burnt = 0;
  talks = 0;
  /** the army was called in (once) */
  army = false;
  private acc = 0;
  private talkCd = 0;

  constructor(private g: Game) {}

  isUnlocked(id: string): boolean {
    return this.unlocked.includes(id);
  }

  /** 10 Hz. */
  tick(dt: number): void {
    const g = this.g;
    this.maxStars = Math.max(this.maxStars, g.wanted.stars);
    const r = roomAt(g.player.x);
    if (r >= 0 && !this.wentUnder) {
      const b = g.rooms.building(r);
      if (b && b.bid && underground(BUILDINGS[b.bid])) this.wentUnder = true;
    }
    if (this.talkCd > 0) this.talkCd -= dt;
    this.talk();
    this.acc += dt;
    if (this.acc < 1) return;
    this.acc = 0;
    let n = 0;
    for (const it of g.backdrop.items) if (it.layer === 'far' && it.burnt >= 1) n++;
    this.burnt = n;
    // enough is enough: the army is called in (straight to five stars)
    if (!this.army && (g.copsKilled >= ARMY_COPS || n >= ARMY_BURNT)) {
      this.army = true;
      g.wanted.add(Math.max(0, WANTED_AT[4] + 20 - g.wanted.crime));
      g.dialog.say('📻 Police radio', g.copsKilled >= ARMY_COPS ? 'Officer down... fifteen officers down! Send in EVERYTHING!' : 'The town is burning! Send in EVERYTHING!');
    }
    for (const c of CHAPTERS) {
      if (this.isUnlocked(c.id) || !c.when(g, this)) continue;
      this.unlocked.push(c.id);
      g.dialog.say('📜 ' + c.title, c.text);
      g.sound('spore', g.player.x, 0.8);
      break; // one at a time
    }
  }

  /** Named characters say their next line when he walks up to them. */
  private talk(): void {
    const g = this.g, p = g.player;
    // one thing at a time: wait until the player has read what is on screen
    if (this.talkCd > 0 || p.dead || g.dialog.open) return;
    for (const c of g.creatures.list) {
      const t = c.talk;
      if (!t || !c.alive || c.dead || c.state === 'flee' || c.state === 'limp') continue;
      if (Math.abs(c.x - p.x) > 2.4 || Math.abs(c.y - p.y) > 2 || !sameRegion(c.x, p.x)) continue;
      const line = t.lines[Math.min(t.i, t.lines.length - 1)]!;
      g.dialog.say(t.name, line);
      g.sound('waaah', c.x, 0.3);
      this.talks++;
      if (t.i === t.lines.length - 1 && t.name === 'Mayor Bumble' && g.fun.found('mayor')) g.things.coins(c.x, c.y + 1, 3);
      t.i = Math.min(t.i + 1, t.lines.length - 1);
      this.talkCd = 6;
      return;
    }
  }
}
