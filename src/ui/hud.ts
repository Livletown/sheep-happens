/** DOM HUD, built once: top bar (tools, potion selector, pause), pause panel, overlays. No per-frame DOM work. */
import { TOOLS, POTIONS, WEAPONS, type ToolId } from '../data/tools';
import { strainDef } from '../data/fungi';
import { hintFor } from '../data/discover';
import { itemName, type Item } from '../data/items';
import type { Inventory } from '../entities/inventory';

export interface HudHandlers {
  tool(t: ToolId): void;
  potion(p: number): void;
  weapon(w: number): void;
  pause(open: boolean): void;
  reset(): void;
  mute(m: boolean): void;
  diagnostics(on: boolean): void;
  chaos(on: boolean): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  parent.appendChild(e);
  return e;
}

/** Tap handler that works for touch, pen and mouse, and never lets the event reach the game. */
function onTap(e: HTMLElement, f: () => void): void {
  e.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    f();
  });
  e.addEventListener('click', (ev) => ev.preventDefault());
}

export class Hud {
  readonly root: HTMLElement;
  private toolBtns = new Map<ToolId, HTMLButtonElement>();
  private potionBtns = new Map<number, HTMLButtonElement>();
  private weaponBtns = new Map<number, HTMLButtonElement>();
  private weaponBar!: HTMLElement;
  private weaponIcon: HTMLElement | undefined;
  private nameTag!: HTMLElement;
  private potionDot: HTMLElement;
  private potionBar: HTMLElement;
  private panel: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private diagBtn: HTMLButtonElement;
  private chaosBtn: HTMLButtonElement;
  readonly startOverlay: HTMLElement;
  state = { tool: 'bomb' as ToolId, potion: 0, weapon: 0, paused: false, muted: false, diag: false, chaos: true, potionsOpen: false, weaponsOpen: false };

  private inv: Inventory | null = null;

  /**
   * What the wizard has found changed (or a new world): tools you don't have are hidden, potions
   * and weapons you haven't found are dimmed (tap one: where to find it). Only called on a change.
   */
  sync(inv: Inventory, tool: ToolId): void {
    this.inv = inv;
    for (const [id, b] of this.toolBtns) b.classList.toggle('unavailable', !inv.toolAvailable(id));
    for (const [i, b] of this.potionBtns) b.classList.toggle('locked', !inv.potions.has(i));
    for (const [i, b] of this.weaponBtns) b.classList.toggle('locked', !inv.weapons.has(i));
    // the game must always use what the HUD shows (after a reset the game had gone back to its
    // defaults while the HUD still showed the old choice: water threw fire, the pistol slashed)
    if (inv.potions.has(this.state.potion)) this.selectPotion(this.state.potion, false);
    else {
      const first = [...inv.potions][0];
      if (first !== undefined) this.selectPotion(first, false);
    }
    if (inv.weapons.has(this.state.weapon)) this.selectWeapon(this.state.weapon, false);
    else {
      const first = [...inv.weapons][0];
      if (first !== undefined) this.selectWeapon(first, false);
    }
    this.state.tool = tool;
    for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === tool);
    if (tool !== 'potion') this.setPotionsOpen(false);
    if (tool !== 'weapon') this.setWeaponsOpen(false);
  }

  /** Something new was found: say so (the selected tool stays what it was: you choose). */
  onFound(it: Item): void {
    this.showName('Found: ' + itemName(it) + ' (now in your bag)', 2400);
  }

  private lockedHint(it: Item, strain?: number): boolean {
    if (!this.inv || this.inv.has(it)) return false;
    this.setPotionsOpen(false);
    this.setWeaponsOpen(false);
    this.showName('🔒 ' + hintFor(it, strain), 3200);
    return true;
  }

  constructor(parent: HTMLElement, private h: HudHandlers) {
    this.root = el('div', 'hud', parent);
    const bar = el('div', 'topbar', this.root);
    const tools = el('div', 'tools', bar);
    for (const t of TOOLS) {
      const b = el('button', 'btn tool', tools);
      b.setAttribute('aria-label', t.label);
      b.dataset.tool = t.id;
      const ic = el('span', 'icon', b, t.icon);
      if (t.id === 'potion') {
        this.potionDotEl = el('span', 'pdot', b);
      }
      if (t.id === 'weapon') this.weaponIcon = ic;
      onTap(b, () => this.selectTool(t.id));
      this.toolBtns.set(t.id, b);
    }
    this.potionDot = this.potionDotEl!;
    this.potionBar = el('div', 'potions hidden', this.root);
    POTIONS.forEach((p, i) => {
      const b = el('button', 'btn potion' + (p.fungal ? ' fungal' : ''), this.potionBar);
      b.setAttribute('aria-label', p.name + ' potion');
      b.title = p.fungal ? p.name + ' (' + strainDef(p.strain).latin + ')' : p.name;
      b.dataset.potion = String(i);
      const d = el('span', 'flask', b);
      d.style.background = p.color;
      d.style.boxShadow = `inset -4px -4px 0 rgba(0,0,0,0.18), 0 0 0 2px ${p.light}`;
      if (p.fungal) {
        const cap = el('span', 'cap', b);
        cap.style.background = strainDef(p.strain).cap;
      }
      el('span', 'plabel', b, p.name);
      onTap(b, () => this.selectPotion(i));
      this.potionBtns.set(i, b);
    });
    this.weaponBar = el('div', 'potions weapons hidden', this.root);
    WEAPONS.forEach((w, i) => {
      const b = el('button', 'btn potion weapon', this.weaponBar);
      b.setAttribute('aria-label', w.name);
      b.title = w.name;
      b.dataset.weapon = String(i);
      el('span', 'icon', b, w.icon);
      el('span', 'plabel', b, w.name);
      onTap(b, () => this.selectWeapon(i));
      this.weaponBtns.set(i, b);
    });
    this.nameTag = el('div', 'nametag hidden', this.root);
    el('div', 'spacer', bar);
    const pause = el('button', 'btn pause', bar, 'II');
    pause.setAttribute('aria-label', 'Pause');
    onTap(pause, () => this.setPaused(!this.state.paused));

    this.panel = el('div', 'panel hidden', this.root);
    const card = el('div', 'card', this.panel);
    el('div', 'title', card, 'The Mushroomer');
    const resume = el('button', 'pbtn primary', card, 'Resume');
    onTap(resume, () => this.setPaused(false));
    const reset = el('button', 'pbtn', card, 'Reset world');
    reset.dataset.action = 'reset';
    onTap(reset, () => {
      this.h.reset();
      this.setPaused(false);
    });
    this.muteBtn = el('button', 'pbtn', card, 'Sound: on');
    onTap(this.muteBtn, () => {
      this.state.muted = !this.state.muted;
      this.muteBtn.textContent = this.state.muted ? 'Sound: off' : 'Sound: on';
      this.h.mute(this.state.muted);
    });
    this.diagBtn = el('button', 'pbtn', card, 'Diagnostics: off');
    this.diagBtn.dataset.action = 'diag';
    onTap(this.diagBtn, () => {
      this.state.diag = !this.state.diag;
      this.diagBtn.textContent = this.state.diag ? 'Diagnostics: on' : 'Diagnostics: off';
      this.h.diagnostics(this.state.diag);
    });
    this.chaosBtn = el('button', 'pbtn', card, 'Chaos meter: on');
    onTap(this.chaosBtn, () => {
      this.state.chaos = !this.state.chaos;
      this.chaosBtn.textContent = this.state.chaos ? 'Chaos meter: on' : 'Chaos meter: off';
      this.h.chaos(this.state.chaos);
    });
    el('div', 'hint', card, 'Bottom-left: run · ⤴ jump · anywhere else: use tool (left or right of you)');

    const rot = el('div', 'rotate', this.root);
    el('div', 'phone', rot);
    el('div', 'rtext', rot, 'Rotate your phone');

    this.startOverlay = el('div', 'start', this.root);
    el('div', 'logo', this.startOverlay, 'THE MUSHROOMER');
    el('div', 'tap', this.startOverlay, 'Tap to start the mess');
    el('div', 'subtap', this.startOverlay, 'You only have your telekinesis. Explore the town: walk to a door and press 🚪 to go in.');

    this.selectPotion(0, false);
    this.selectWeapon(0, false);
    this.selectTool('hand');
    this.setPotionsOpen(false);
    this.setWeaponsOpen(false);
  }
  private potionDotEl: HTMLElement | undefined;

  selectTool(t: ToolId): void {
    if (t === 'potion' && this.state.tool === 'potion') {
      this.setPotionsOpen(!this.state.potionsOpen);
    } else this.setPotionsOpen(t === 'potion');
    if (t === 'weapon' && this.state.tool === 'weapon') this.setWeaponsOpen(!this.state.weaponsOpen);
    else this.setWeaponsOpen(t === 'weapon');
    this.state.tool = t;
    for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === t);
    this.h.tool(t);
  }

  selectPotion(p: number, switchTool = true): void {
    const pd = POTIONS[p];
    if (switchTool && pd && this.lockedHint({ kind: 'potion', i: p }, pd.fungal ? pd.strain : undefined)) return;
    this.state.potion = p;
    for (const [id, b] of this.potionBtns) b.classList.toggle('active', id === p);
    const def = POTIONS[p] ?? POTIONS[0]!;
    this.potionDot.style.background = def.color;
    this.h.potion(p);
    if (switchTool) this.showName(def.fungal ? def.name + ' · ' + strainDef(def.strain).latin : def.name);
    if (switchTool && this.state.tool !== 'potion') {
      this.state.tool = 'potion';
      for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === 'potion');
      this.h.tool('potion');
    }
    this.setPotionsOpen(false);
  }

  selectWeapon(w: number, switchTool = true): void {
    if (switchTool && this.lockedHint({ kind: 'weapon', i: w })) return;
    this.state.weapon = w;
    for (const [id, b] of this.weaponBtns) b.classList.toggle('active', id === w);
    const def = WEAPONS[w] ?? WEAPONS[0]!;
    if (this.weaponIcon) this.weaponIcon.textContent = def.icon;
    this.h.weapon(w);
    if (switchTool) {
      this.showName(def.name);
      if (this.state.tool !== 'weapon') {
        this.state.tool = 'weapon';
        for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === 'weapon');
        this.h.tool('weapon');
      }
    }
    this.setWeaponsOpen(false);
  }

  setWeaponsOpen(open: boolean): void {
    this.state.weaponsOpen = open;
    this.weaponBar.classList.toggle('hidden', !open);
    if (open) this.setPotionsOpen(false);
  }

  private nameTimer = 0;
  /** Short label under the top bar when you pick a potion or a weapon (DOM, only on selection). */
  showName(text: string, ms = 1600): void {
    this.nameTag.textContent = text;
    this.nameTag.classList.remove('hidden');
    clearTimeout(this.nameTimer);
    this.nameTimer = window.setTimeout(() => this.nameTag.classList.add('hidden'), ms);
  }

  setPotionsOpen(open: boolean): void {
    if (open && this.weaponBar) this.setWeaponsOpen(false);
    this.state.potionsOpen = open;
    this.potionBar.classList.toggle('hidden', !open);
  }

  setPaused(p: boolean): void {
    this.state.paused = p;
    this.panel.classList.toggle('hidden', !p);
    this.h.pause(p);
  }

  hideStart(): void {
    this.startOverlay.classList.add('hidden');
  }
}
