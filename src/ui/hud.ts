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
  music(on: boolean): void;
  diagnostics(on: boolean): void;
  chaos(on: boolean): void;
  /** what the menu shows (asked only when it opens / a tab is picked) */
  info(): MenuInfo;
  bribe(): boolean;
  /** the message box was tapped */
  dialogNext(): void;
  /** the trap button tapped again: next kind of trap */
  cycleTrap(): void;
}

export interface MenuInfo {
  sections: { name: string; x0: number; x1: number; visited: boolean }[];
  worldW: number;
  playerX: number;
  money: number;
  stars: number;
  bribeCost: number;
  items: { name: string; icon: string; found: boolean; hint: string }[];
  stats: [string, string][];
  journal: { title: string; text: string; unlocked: boolean; hint: string }[];
  secrets: { name: string; found: boolean; hint: string }[];
}

type Tab = 'map' | 'journal' | 'collection' | 'stats' | 'settings';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  parent.appendChild(e);
  return e;
}

/**
 * Tap handler that works for touch, pen and mouse, and never lets the event reach the game.
 * Inside the (scrollable) menu a tap fires on release, and only if the finger did not move: a
 * finger that drags scrolls the menu instead (the browser then cancels the pointer).
 */
function onTap(e: HTMLElement, f: () => void): void {
  if (e.closest('.card.menu')) {
    let sx = 0, sy = 0, down = false;
    e.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      down = true;
      sx = ev.clientX;
      sy = ev.clientY;
    });
    e.addEventListener('pointerup', (ev) => {
      ev.stopPropagation();
      if (down && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 12) f();
      down = false;
    });
    e.addEventListener('pointercancel', () => (down = false));
    e.addEventListener('click', (ev) => ev.preventDefault());
    return;
  }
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
  private dlg!: HTMLElement;
  private dlgWho!: HTMLElement;
  private dlgText!: HTMLElement;
  private dlgMore!: HTMLElement;

  /** Show a message (or hide the box): called only when it changes. */
  showDialog(who: string, text: string, more: number): void {
    if (!text) {
      this.dlg.classList.add('hidden');
      return;
    }
    this.dlg.classList.remove('hidden');
    this.dlgWho.textContent = who;
    this.dlgWho.classList.toggle('hidden', !who);
    this.dlgText.textContent = text;
    this.dlgMore.textContent = more > 0 ? '▶ tap (' + more + ' more)' : '▶ tap';
  }
  private menuCard!: HTMLElement;
  private track!: HTMLElement;
  private thumb!: HTMLElement;

  /** Size / place the menu scrollbar's thumb (hidden when everything fits). */
  syncScroll(): void {
    const c = this.menuCard;
    if (!c) return;
    const over = c.scrollHeight - c.clientHeight;
    this.track.classList.toggle('hidden', over <= 2);
    if (over <= 2) return;
    const h = this.track.clientHeight;
    const th = Math.max(36, (h * c.clientHeight) / c.scrollHeight);
    this.thumb.style.height = th + 'px';
    this.thumb.style.transform = 'translateY(' + ((h - th) * (c.scrollTop / over)).toFixed(1) + 'px)';
  }
  private muteBtn: HTMLButtonElement;
  private diagBtn: HTMLButtonElement;
  private chaosBtn: HTMLButtonElement;
  readonly startOverlay: HTMLElement;
  state = { tool: 'bomb' as ToolId, potion: 0, spore: 1, weapon: 0, paused: false, muted: false, diag: false, chaos: true, potionsOpen: false, weaponsOpen: false };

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
    if (!inv.potions.has(this.state.spore)) {
      const first = [...inv.potions].find((i) => POTIONS[i]?.fungal);
      if (first !== undefined) this.state.spore = first;
    }
    if (inv.potions.has(this.state.potion) && !POTIONS[this.state.potion]?.fungal) this.selectPotion(this.state.potion, false);
    else {
      const first = [...inv.potions].find((i) => !POTIONS[i]?.fungal);
      if (first !== undefined) this.selectPotion(first, false);
    }
    // the game throws what the selected tool shows
    if (tool === 'spore') this.h.potion(this.state.spore);
    if (inv.weapons.has(this.state.weapon)) this.selectWeapon(this.state.weapon, false);
    else {
      const first = [...inv.weapons][0];
      if (first !== undefined) this.selectWeapon(first, false);
    }
    this.state.tool = tool;
    for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === tool);
    if (tool !== 'potion' && tool !== 'spore') this.setPotionsOpen(false);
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
      el('span', 'tlabel', b, t.short);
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
      b.setAttribute('aria-label', p.name + (p.fungal ? ' spores' : ' potion'));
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
    const wrap = el('div', 'mwrap', this.panel);
    const card = el('div', 'card menu', wrap);
    this.menuCard = card;
    // a scrollbar you can drag (and tap) to reach the end of the menu
    this.track = el('div', 'mscroll', wrap);
    this.track.dataset.action = 'scrollbar';
    this.thumb = el('div', 'mthumb', this.track);
    card.addEventListener('scroll', () => this.syncScroll(), { passive: true });
    const drag = (ev: PointerEvent) => {
      const r = this.track.getBoundingClientRect();
      const th = this.thumb.offsetHeight;
      const u = Math.max(0, Math.min(1, (ev.clientY - r.top - th / 2) / Math.max(1, r.height - th)));
      card.scrollTop = u * (card.scrollHeight - card.clientHeight);
      this.syncScroll();
    };
    let dragging = false;
    this.track.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dragging = true;
      try {
        this.track.setPointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      drag(ev);
    });
    this.track.addEventListener('pointermove', (ev) => {
      if (dragging) drag(ev);
    });
    const stop = () => (dragging = false);
    this.track.addEventListener('pointerup', stop);
    this.track.addEventListener('pointercancel', stop);
    const head = el('div', 'mhead', card);
    el('div', 'title', head, '🍄 The Mushroomer');
    this.moneyEl = el('div', 'mmoney', head, '');
    const resume = el('button', 'pbtn primary big', card, '▶  Resume');
    onTap(resume, () => this.setPaused(false));
    this.bribeBtn = el('button', 'pbtn bribe hidden', card, '');
    onTap(this.bribeBtn, () => {
      if (this.h.bribe()) this.refreshMenu();
    });
    const tabs = el('div', 'tabs', card);
    for (const [id, label] of [['map', '🗺 Map'], ['journal', '📜 Journal'], ['collection', '🎒 Items'], ['stats', '📊 Stats'], ['settings', '⚙']] as const) {
      const b = el('button', 'tab', tabs, label);
      b.dataset.tab = id;
      onTap(b, () => this.showTab(id));
      this.tabBtns.set(id, b);
    }
    this.mapPane = el('div', 'pane map', card);
    this.journalPane = el('div', 'pane journal hidden', card);
    this.collectionPane = el('div', 'pane collection hidden', card);
    this.statsPane = el('div', 'pane stats hidden', card);
    const settings = el('div', 'pane settings hidden', card);
    this.settingsPane = settings;
    const reset = el('button', 'pbtn', settings, 'Reset world');
    reset.dataset.action = 'reset';
    onTap(reset, () => {
      this.h.reset();
      this.setPaused(false);
    });
    this.muteBtn = el('button', 'pbtn', settings, 'Sound: on');
    onTap(this.muteBtn, () => {
      this.state.muted = !this.state.muted;
      this.muteBtn.textContent = this.state.muted ? 'Sound: off' : 'Sound: on';
      this.h.mute(this.state.muted);
    });
    const musicBtn = el('button', 'pbtn', settings, 'Music: on');
    musicBtn.dataset.action = 'music';
    let musicOn = true;
    onTap(musicBtn, () => {
      musicOn = !musicOn;
      musicBtn.textContent = musicOn ? 'Music: on' : 'Music: off';
      this.h.music(musicOn);
    });
    this.diagBtn = el('button', 'pbtn', settings, 'Diagnostics: off');
    this.diagBtn.dataset.action = 'diag';
    onTap(this.diagBtn, () => {
      this.state.diag = !this.state.diag;
      this.diagBtn.textContent = this.state.diag ? 'Diagnostics: on' : 'Diagnostics: off';
      this.h.diagnostics(this.state.diag);
    });
    this.chaosBtn = el('button', 'pbtn', settings, 'Chaos meter: on');
    onTap(this.chaosBtn, () => {
      this.state.chaos = !this.state.chaos;
      this.chaosBtn.textContent = this.state.chaos ? 'Chaos meter: on' : 'Chaos meter: off';
      this.h.chaos(this.state.chaos);
    });
    el('div', 'hint', settings, 'Bottom-left: run · ⤴ jump · 🚪 doors, stairs, cars · anywhere else: use your tool (left or right of you)');
    this.showTab('map');

    const rot = el('div', 'rotate', this.root);
    el('div', 'phone', rot);
    el('div', 'rtext', rot, 'Rotate your phone');

    // the RPG message box: stays until tapped
    this.dlg = el('div', 'dialog hidden', this.root);
    this.dlgWho = el('div', 'dwho', this.dlg);
    this.dlgText = el('div', 'dtext', this.dlg);
    this.dlgMore = el('div', 'dmore', this.dlg);
    this.dlg.dataset.action = 'dialog';
    onTap(this.dlg, () => this.h.dialogNext());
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
  private sporeMode = false;

  selectTool(t: ToolId): void {
    // the bar shows potions or spores, never both
    this.sporeMode = t === 'spore';
    for (const [i, b] of this.potionBtns) b.classList.toggle('hidden', !!POTIONS[i]?.fungal !== this.sporeMode);
    if ((t === 'potion' || t === 'spore') && this.state.tool === t) {
      this.setPotionsOpen(!this.state.potionsOpen);
    } else this.setPotionsOpen(t === 'potion' || t === 'spore');
    if (t === 'potion') this.h.potion(this.state.potion);
    if (t === 'spore') this.h.potion(this.state.spore);
    if (t === 'trap' && this.state.tool === 'trap') this.h.cycleTrap();
    if (t === 'weapon' && this.state.tool === 'weapon') this.setWeaponsOpen(!this.state.weaponsOpen);
    else this.setWeaponsOpen(t === 'weapon');
    this.state.tool = t;
    for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === t);
    this.h.tool(t);
  }

  selectPotion(p: number, switchTool = true): void {
    const pd = POTIONS[p];
    if (switchTool && pd && this.lockedHint({ kind: 'potion', i: p }, pd.fungal ? pd.strain : undefined)) return;
    const def = POTIONS[p] ?? POTIONS[0]!;
    const tool: ToolId = def.fungal ? 'spore' : 'potion';
    if (def.fungal) this.state.spore = p;
    else {
      this.state.potion = p;
      this.potionDot.style.background = def.color;
    }
    for (const [id, b] of this.potionBtns) b.classList.toggle('active', id === this.state.potion || id === this.state.spore);
    if (switchTool || this.state.tool === tool) this.h.potion(p);
    if (switchTool) this.showName(def.fungal ? def.name + ' spores · ' + strainDef(def.strain).latin : def.name + ' potion');
    if (switchTool && this.state.tool !== tool) {
      this.state.tool = tool;
      for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === tool);
      this.h.tool(tool);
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
    if (p) {
      this.refreshMenu();
      this.menuCard.scrollTop = 0;
      requestAnimationFrame(() => this.syncScroll());
    }
  }

  private tabBtns = new Map<Tab, HTMLButtonElement>();
  private mapPane!: HTMLElement;
  private collectionPane!: HTMLElement;
  private journalPane!: HTMLElement;
  private statsPane!: HTMLElement;
  private settingsPane!: HTMLElement;
  private moneyEl!: HTMLElement;
  private bribeBtn!: HTMLButtonElement;
  private tab: Tab = 'map';

  showTab(t: Tab): void {
    this.tab = t;
    for (const [id, b] of this.tabBtns) b.classList.toggle('active', id === t);
    this.mapPane.classList.toggle('hidden', t !== 'map');
    this.collectionPane.classList.toggle('hidden', t !== 'collection');
    this.journalPane.classList.toggle('hidden', t !== 'journal');
    this.statsPane.classList.toggle('hidden', t !== 'stats');
    this.settingsPane.classList.toggle('hidden', t !== 'settings');
    if (this.state.paused) this.refreshMenu();
    requestAnimationFrame(() => this.syncScroll());
  }

  /** Rebuild the menu's contents (only when it is opened or a tab is picked). */
  private refreshMenu(): void {
    const info = this.h.info();
    this.moneyEl.textContent = '$ ' + info.money + (info.stars > 0 ? '   ' + '★'.repeat(info.stars) : '');
    this.bribeBtn.classList.toggle('hidden', info.stars === 0);
    this.bribeBtn.textContent = '🤝 Bribe the police ($' + info.bribeCost + ')';
    this.bribeBtn.classList.toggle('disabled', info.money < info.bribeCost);
    if (this.tab === 'map') {
      this.mapPane.textContent = '';
      const strip = el('div', 'mapstrip', this.mapPane);
      for (const sec of info.sections) {
        const d = el('div', 'msec' + (sec.visited ? ' visited' : ''), strip, sec.visited ? sec.name : '???');
        d.style.flexGrow = String(sec.x1 - sec.x0);
      }
      const me = el('div', 'mme', strip, '🧙');
      me.style.left = (100 * info.playerX) / info.worldW + '%';
      el('div', 'hint', this.mapPane, 'The street goes on for 800 m. Places you have not visited yet are marked ???');
    } else if (this.tab === 'journal') {
      this.journalPane.textContent = '';
      const n = info.journal.filter((c) => c.unlocked).length;
      el('div', 'hint', this.journalPane, 'The Mycelium speaks. ' + n + ' / ' + info.journal.length + ' chapters');
      for (const c of info.journal) {
        const e = el('div', 'jentry' + (c.unlocked ? '' : ' locked'), this.journalPane);
        el('div', 'jtitle', e, c.unlocked ? '📜 ' + c.title : '🔒 ???');
        el('div', 'jtext', e, c.unlocked ? c.text : c.hint);
      }
      const k = info.secrets.filter((x) => x.found).length;
      el('div', 'jsub', this.journalPane, '★ Secrets: ' + k + ' / ' + info.secrets.length);
      const grid = el('div', 'cgrid', this.journalPane);
      for (const x of info.secrets) {
        const c = el('div', 'citem' + (x.found ? ' found' : ''), grid);
        el('div', 'cicon', c, x.found ? '★' : '?');
        el('div', 'cname', c, x.found ? x.name : x.hint);
      }
    } else if (this.tab === 'collection') {
      this.collectionPane.textContent = '';
      const n = info.items.filter((i) => i.found).length;
      el('div', 'hint', this.collectionPane, n + ' / ' + info.items.length + ' found');
      const grid = el('div', 'cgrid', this.collectionPane);
      for (const it of info.items) {
        const c = el('div', 'citem' + (it.found ? ' found' : ''), grid);
        el('div', 'cicon', c, it.found ? it.icon : '?');
        el('div', 'cname', c, it.found ? it.name : it.hint);
      }
    } else if (this.tab === 'stats') {
      this.statsPane.textContent = '';
      const tbl = el('div', 'stbl', this.statsPane);
      for (const [k, v] of info.stats) {
        el('div', 'sk', tbl, k);
        el('div', 'sv', tbl, v);
      }
    }
  }

  hideStart(): void {
    this.startOverlay.classList.add('hidden');
  }
}
