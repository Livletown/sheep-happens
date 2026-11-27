/** DOM HUD, built once: top bar (tools, potion selector, pause), pause panel, overlays. No per-frame DOM work. */
import { TOOLS, POTIONS, type ToolId } from '../data/tools';
import type { EffectId } from '../data/effects';

export interface HudHandlers {
  tool(t: ToolId): void;
  potion(p: EffectId): void;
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
  private potionBtns = new Map<EffectId, HTMLButtonElement>();
  private potionDot: HTMLElement;
  private potionBar: HTMLElement;
  private panel: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private diagBtn: HTMLButtonElement;
  private chaosBtn: HTMLButtonElement;
  readonly startOverlay: HTMLElement;
  state = { tool: 'bomb' as ToolId, potion: 0 as EffectId, paused: false, muted: false, diag: false, chaos: true, potionsOpen: false };

  constructor(parent: HTMLElement, private h: HudHandlers) {
    this.root = el('div', 'hud', parent);
    const bar = el('div', 'topbar', this.root);
    const tools = el('div', 'tools', bar);
    for (const t of TOOLS) {
      const b = el('button', 'btn tool', tools);
      b.setAttribute('aria-label', t.label);
      b.dataset.tool = t.id;
      el('span', 'icon', b, t.icon);
      if (t.id === 'potion') {
        this.potionDotEl = el('span', 'pdot', b);
      }
      onTap(b, () => this.selectTool(t.id));
      this.toolBtns.set(t.id, b);
    }
    this.potionDot = this.potionDotEl!;
    this.potionBar = el('div', 'potions hidden', bar);
    for (const p of POTIONS) {
      const b = el('button', 'btn potion', this.potionBar);
      b.setAttribute('aria-label', p.name + ' potion');
      b.dataset.potion = String(p.eff);
      const d = el('span', 'flask', b);
      d.style.background = p.color;
      d.style.boxShadow = `inset -4px -4px 0 rgba(0,0,0,0.18), 0 0 0 2px ${p.light}`;
      onTap(b, () => this.selectPotion(p.eff));
      this.potionBtns.set(p.eff, b);
    }
    el('div', 'spacer', bar);
    const pause = el('button', 'btn pause', bar, 'II');
    pause.setAttribute('aria-label', 'Pause');
    onTap(pause, () => this.setPaused(!this.state.paused));

    this.panel = el('div', 'panel hidden', this.root);
    const card = el('div', 'card', this.panel);
    el('div', 'title', card, 'Sheep Happens');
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
    el('div', 'hint', card, 'Left thumb: run · ⤴ jump · right side: use tool');

    const rot = el('div', 'rotate', this.root);
    el('div', 'phone', rot);
    el('div', 'rtext', rot, 'Rotate your phone');

    this.startOverlay = el('div', 'start', this.root);
    el('div', 'logo', this.startOverlay, 'SHEEP HAPPENS');
    el('div', 'tap', this.startOverlay, 'Tap to smash');

    this.selectPotion(POTIONS[0]!.eff, false);
    this.selectTool('bomb');
    this.setPotionsOpen(false);
  }
  private potionDotEl: HTMLElement | undefined;

  selectTool(t: ToolId): void {
    if (t === 'potion' && this.state.tool === 'potion') {
      this.setPotionsOpen(!this.state.potionsOpen);
    } else this.setPotionsOpen(t === 'potion');
    this.state.tool = t;
    for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === t);
    this.h.tool(t);
  }

  selectPotion(p: EffectId, switchTool = true): void {
    this.state.potion = p;
    for (const [id, b] of this.potionBtns) b.classList.toggle('active', id === p);
    const def = POTIONS.find((x) => x.eff === p)!;
    this.potionDot.style.background = def.color;
    this.h.potion(p);
    if (switchTool && this.state.tool !== 'potion') {
      this.state.tool = 'potion';
      for (const [id, b] of this.toolBtns) b.classList.toggle('active', id === 'potion');
      this.h.tool('potion');
    }
    this.setPotionsOpen(false);
  }

  setPotionsOpen(open: boolean): void {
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
