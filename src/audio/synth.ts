/**
 * Everything synthesised with Web Audio: no audio files. Starts on the first touch,
 * caps simultaneous voices, and fails silently (the game keeps running without sound).
 */
import type { SoundName, SoundQueue } from '../fx/juice';

/** music volume (under the sound effects) */
export const MUSIC_VOL = 0.18;
const D = [62, 66, 69], G = [55, 59, 62], Bm = [59, 62, 66], A = [57, 61, 64];
const Dm = [62, 65, 69], Bb = [58, 62, 65], C = [60, 64, 67];
const Am = [57, 60, 64], Em = [52, 55, 59], E = [52, 56, 59];
/** chord progressions (MIDI notes), one chord per bar: calm (D major), chase (D minor), prison (A minor) */
const MUSIC_PROG: readonly (readonly (readonly number[])[])[] = [
  [D, G, Bm, A, D, G, A, D],
  [Dm, Bb, C, A, Dm, Bb, C, A],
  [Am, Em, Am, E],
  [D, Bm, G, A],
];
/**
 * The tunes, written out: 8 steps per bar (MIDI note, 0 = the previous note keeps ringing / rest).
 * Calm: a folk air in two phrases; chase: a driving riff then a falling answer; prison: a slow lament.
 */
const MELODY: readonly (readonly number[])[][] = [
  [
    [74, 0, 76, 78, 81, 0, 78, 0], [79, 0, 78, 76, 74, 0, 71, 0], [71, 0, 74, 76, 78, 0, 76, 74], [76, 0, 0, 73, 69, 0, 0, 0],
    [78, 0, 76, 74, 76, 0, 78, 0], [79, 0, 81, 79, 78, 0, 74, 0], [76, 0, 74, 73, 74, 0, 76, 0], [74, 0, 0, 0, 0, 0, 0, 0],
  ],
  [
    [74, 74, 77, 74, 81, 0, 77, 74], [74, 74, 77, 74, 82, 0, 81, 77], [76, 76, 79, 76, 84, 0, 79, 76], [73, 0, 76, 0, 79, 0, 81, 0],
    [81, 0, 79, 77, 76, 0, 74, 0], [77, 0, 76, 74, 72, 0, 74, 0], [76, 0, 77, 79, 81, 0, 79, 76], [73, 0, 0, 76, 73, 0, 69, 0],
  ],
  [[69, 0, 72, 0, 76, 0, 74, 72], [71, 0, 0, 67, 64, 0, 0, 0], [72, 0, 71, 69, 71, 0, 72, 0], [68, 0, 0, 0, 64, 0, 0, 0]],
  // disco (jukebox): octave-jumping bass under a bright hook
  [[78, 0, 78, 81, 0, 78, 76, 0], [74, 0, 74, 78, 0, 74, 71, 0], [71, 0, 74, 0, 79, 0, 78, 76], [76, 0, 73, 0, 69, 0, 0, 0]],
];

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voices = 0;
  private readonly maxVoices = 10;
  private last = new Map<SoundName, number>();
  muted = false;
  failed = false;
  played = 0;

  /** Must be called from a user gesture. */
  start(): void {
    if (this.ctx || this.failed) {
      void this.ctx?.resume().catch(() => {});
      return;
    }
    try {
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
        this.failed = true;
        return;
      }
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.7;
      master.connect(comp);
      comp.connect(ctx.destination);
      const len = ctx.sampleRate * 1.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < len; i++) {
        s = (s * 1103515245 + 12345) >>> 0;
        d[i] = (s / 4294967296) * 2 - 1;
      }
      this.ctx = ctx;
      this.master = master;
      this.noise = buf;
      void ctx.resume().catch(() => {});
    } catch {
      this.failed = true;
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.02);
  }

  suspend(): void {
    void this.ctx?.suspend().catch(() => {});
  }
  resume(): void {
    void this.ctx?.resume().catch(() => {});
  }

  // ---------------------------------------------------------------- music
  /**
   * Generated background music (no files): a little folk tune that follows the mood:
   * 0 calm (major, gentle plucks), 1 chased by the police (minor, faster, drums), 2 in prison
   * (slow and sparse). Notes are scheduled a little ahead on the audio clock, a few per beat.
   */
  musicOn = true;
  private musicGain: GainNode | null = null;
  private mNext = 0;
  private mStep = 0;
  private mMood = 0;

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(on ? MUSIC_VOL : 0, this.ctx.currentTime, 0.3);
  }

  music(mood: number): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || !this.musicOn || ctx.state !== 'running' || !this.master) return;
    if (!this.musicGain) {
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = MUSIC_VOL;
      this.musicGain.connect(this.master);
      this.mNext = ctx.currentTime + 0.2;
    }
    if (mood !== this.mMood) {
      // a new mood starts its tune from the top
      this.mMood = mood;
      this.mStep = 0;
    }
    const beat = mood === 1 ? 0.15 : mood === 2 ? 0.45 : mood === 3 ? 0.13 : 0.27;
    if (this.mNext < ctx.currentTime) this.mNext = ctx.currentTime + 0.05;
    while (this.mNext < ctx.currentTime + 0.25) {
      this.musicStep(this.mNext, mood, beat, this.mStep);
      this.mNext += beat;
      this.mStep++;
    }
  }

  private musicStep(t: number, mood: number, beat: number, step: number): void {
    const prog = MUSIC_PROG[mood] ?? MUSIC_PROG[0]!;
    const bar = Math.floor(step / 8) % prog.length, k = step % 8;
    const chord = prog[bar]!;
    const dest = this.musicGain!;
    const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    // bass on the beat
    if (mood === 3) {
      // disco bass: octave jumps on every step
      const g = this.ctx!.createGain();
      g.connect(dest);
      this.env(g.gain, t, 0.005, 0.4, beat * 0.9);
      const o = this.osc('triangle', hz(chord[0]! - 24 + (k % 2 ? 12 : 0)), g, t, beat);
      o.onended = () => g.disconnect();
    } else if (k === 0 || (k === 4 && mood !== 2) || (mood === 1 && k % 2 === 0)) {
      const g = this.ctx!.createGain();
      g.connect(dest);
      this.env(g.gain, t, 0.01, mood === 1 ? 0.5 : 0.4, beat * (mood === 1 ? 1.6 : 3.2));
      const o = this.osc('triangle', hz(chord[0]! - 24 + (mood === 1 && k % 4 === 2 ? 7 : 0)), g, t, beat * 4);
      o.onended = () => g.disconnect();
    }
    // the tune (written out); a note rings until the next one
    const line = (MELODY[mood] ?? MELODY[0]!)[bar]!;
    const note = line[k]!;
    if (note > 0) {
      let len = 1;
      while (k + len < 8 && line[k + len] === 0) len++;
      const dur = beat * len * 0.92;
      const g = this.ctx!.createGain();
      const lp = this.filt('lowpass', mood === 1 ? 1700 : 2600, 0.7);
      g.connect(lp);
      lp.connect(dest);
      // a pluck that rings (calm, prison), a tight buzz (chase)
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(mood === 1 ? 0.16 : 0.3, t + 0.012);
      g.gain.exponentialRampToValueAtTime(mood === 1 ? 0.1 : 0.14, t + Math.min(dur, 0.18));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
      const o = this.osc(mood === 1 ? 'square' : 'triangle', hz(note), g, t, dur + 0.15);
      // a soft octave above for a warmer, bell-like tone (not when chased)
      const o2 = mood === 1 ? null : this.osc('sine', hz(note + 12), g, t, dur + 0.15);
      if (o2) o2.detune.value = 4;
      o.onended = () => {
        g.disconnect();
        lp.disconnect();
      };
    }
    // a soft chord pad at the start of each bar (calm and prison)
    if (k === 0 && mood !== 1) {
      for (const n of chord) {
        const g = this.ctx!.createGain();
        g.connect(dest);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.06, t + beat * 2);
        g.gain.exponentialRampToValueAtTime(0.0001, t + beat * 8);
        const o = this.osc('sine', hz(n), g, t, beat * 8.2);
        o.onended = () => g.disconnect();
      }
    }
    // drums when chased: kick on the beat, hats in between
    if ((mood === 1 || mood === 3) && this.noise) {
      if (mood === 3 ? k % 2 === 0 : k % 4 === 0) {
        const g = this.ctx!.createGain();
        g.connect(dest);
        this.env(g.gain, t, 0.003, 0.7, 0.18);
        const o = this.osc('sine', 120, g, t, 0.22);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.15);
        o.onended = () => g.disconnect();
      }
      const g = this.ctx!.createGain();
      const hp = this.filt('highpass', 7000, 0.7);
      g.connect(dest);
      hp.connect(g);
      this.env(g.gain, t, 0.002, k % 2 ? 0.12 : 0.06, 0.05);
      const n = this.noiseSrc(hp, t, 0.07);
      n.onended = () => {
        g.disconnect();
        hp.disconnect();
      };
    }
  }

  private fireGain: GainNode | null = null;
  private acidGain: GainNode | null = null;
  private crackleT = 0;
  private fireSmooth = 0;

  /** Two looping noise voices (fire roar, acid fizz), created once, faded in and out by ambience(). */
  private ensureAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || this.fireGain || !this.noise || !this.master) return;
    const loop = (rate: number): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      s.playbackRate.value = rate;
      s.start();
      return s;
    };
    // (no fire roar: fire is heard by its crackles)
    const fg = ctx.createGain();
    fg.gain.value = 0;
    // acid: a thin, bubbling fizz
    const ag = ctx.createGain();
    ag.gain.value = 0;
    const hp = this.filt('highpass', 3200, 0.7);
    loop(1.3).connect(hp);
    const trem = ctx.createGain();
    trem.gain.value = 0.6;
    hp.connect(trem);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 9;
    const lg2 = ctx.createGain();
    lg2.gain.value = 0.4;
    lfo2.connect(lg2);
    lg2.connect(trem.gain);
    lfo2.start();
    trem.connect(ag);
    ag.connect(this.master);
    this.fireGain = fg;
    this.acidGain = ag;
  }

  /**
   * Per frame: how much fire and acid there is around the camera (0..1). The roar and the fizz
   * follow it smoothly; burning wood also crackles (short random pops).
   */
  ambience(fire: number, acid: number, dt: number): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    try {
      this.ensureAmbience();
      const now = this.ctx.currentTime;
      // the roar was too choppy: fire is heard by its crackles only
      this.fireGain?.gain.setTargetAtTime(0, now, 0.25);
      this.acidGain?.gain.setTargetAtTime(Math.min(1, acid) * 0.16, now, 0.2);
      this.crackleT -= dt;
      if (fire > 0.05 && this.crackleT <= 0 && this.voices < this.maxVoices - 2) {
        this.fireSmooth += (fire - this.fireSmooth) * 0.05;
        this.crackleT = (0.03 + Math.random() * 0.22) / Math.min(1, this.fireSmooth + 0.25);
        this.play('crackle', 0.25 + Math.random() * 0.5 * Math.min(1, fire), Math.random() * 1.2 - 0.6);
      }
    } catch {
      /* never let audio break the game */
    }
  }

  /** Consume queued game sounds; volume attenuated by distance from the camera. */
  flush(q: SoundQueue, camX: number, halfW: number): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') {
      q.clear();
      return;
    }
    try {
      for (let i = 0; i < q.n; i++) {
        const name = q.names[i]!;
        const dx = q.xs[i]! - camX;
        const att = Math.max(0, 1 - Math.max(0, Math.abs(dx) - halfW) / (halfW * 1.5));
        const vol = q.vols[i]! * att;
        if (vol < 0.03) continue;
        const now = this.ctx.currentTime;
        const lt = this.last.get(name) ?? -1;
        if (now - lt < 0.07) continue;
        if (this.voices >= this.maxVoices) continue;
        this.last.set(name, now);
        const pan = Math.max(-1, Math.min(1, dx / (halfW * 1.2)));
        this.play(name, vol, pan);
      }
    } catch {
      /* never let audio break the game */
    }
    q.clear();
  }

  // ------------------------------------------------------------ building blocks

  private out(vol: number, pan: number, dur: number): GainNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = vol;
    let node: AudioNode = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      node = p;
    }
    node.connect(this.master!);
    this.voices++;
    this.played++;
    setTimeout(() => {
      this.voices = Math.max(0, this.voices - 1);
      try {
        node.disconnect();
      } catch {
        /* ignore */
      }
    }, dur * 1000 + 80);
    return g;
  }

  private env(g: AudioParam, t: number, a: number, peak: number, d: number): void {
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private noiseSrc(dest: AudioNode, t: number, dur: number, rate = 1): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = rate;
    s.connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur);
    return s;
  }

  private filt(type: BiquadFilterType, f: number, q = 1): BiquadFilterNode {
    const b = this.ctx!.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  private osc(type: OscillatorType, f: number, dest: AudioNode, t: number, dur: number): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(dest);
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  private play(name: SoundName, vol: number, pan: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + 0.005;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    switch (name) {
      case 'explosion': {
        const out = this.out(vol, pan, 1.4);
        const g1 = ctx.createGain();
        const lp = this.filt('lowpass', 900);
        lp.frequency.setValueAtTime(1800, t);
        lp.frequency.exponentialRampToValueAtTime(120, t + 1.1);
        this.noiseSrc(lp, t, 1.3, 0.8);
        lp.connect(g1);
        g1.connect(out);
        this.env(g1.gain, t, 0.005, 1, 1.2);
        const g2 = ctx.createGain();
        const o = this.osc('sine', 120, g2, t, 0.7);
        o.frequency.exponentialRampToValueAtTime(32, t + 0.6);
        g2.connect(out);
        this.env(g2.gain, t, 0.005, 1.1, 0.6);
        break;
      }
      case 'glass': {
        const out = this.out(vol * 0.55, pan, 0.6);
        const hp = this.filt('highpass', 3500);
        const g1 = ctx.createGain();
        this.noiseSrc(hp, t, 0.25, 1.5);
        hp.connect(g1);
        g1.connect(out);
        this.env(g1.gain, t, 0.002, 0.6, 0.2);
        for (let i = 0; i < 4; i++) {
          const g = ctx.createGain();
          const st = t + i * 0.035 + r(0, 0.02);
          this.osc('sine', r(2600, 5200), g, st, 0.3);
          g.connect(out);
          this.env(g.gain, st, 0.002, 0.25, 0.25);
        }
        break;
      }
      case 'wood': {
        const out = this.out(vol * 0.8, pan, 0.4);
        const bp = this.filt('bandpass', r(500, 900), 2.5);
        const g = ctx.createGain();
        this.noiseSrc(bp, t, 0.2);
        bp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.002, 1, 0.16);
        const g2 = ctx.createGain();
        const o = this.osc('triangle', r(180, 240), g2, t, 0.12);
        o.frequency.exponentialRampToValueAtTime(90, t + 0.1);
        g2.connect(out);
        this.env(g2.gain, t, 0.002, 0.6, 0.1);
        break;
      }
      case 'stone': {
        const out = this.out(vol * 0.8, pan, 0.5);
        const lp = this.filt('lowpass', 700, 1);
        const g = ctx.createGain();
        this.noiseSrc(lp, t, 0.35, 0.6);
        lp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.003, 1, 0.3);
        break;
      }
      case 'metal': {
        const out = this.out(vol * 0.45, pan, 1);
        for (const f of [r(380, 460), r(910, 1050), r(1530, 1700), r(2400, 2600)]) {
          const g = ctx.createGain();
          this.osc('sine', f, g, t, 0.9);
          g.connect(out);
          this.env(g.gain, t, 0.002, 0.3, r(0.4, 0.8));
        }
        break;
      }
      case 'soft':
      case 'bounce': {
        const out = this.out(vol * 0.5, pan, 0.25);
        const lp = this.filt('lowpass', name === 'soft' ? 500 : 1200);
        const g = ctx.createGain();
        this.noiseSrc(lp, t, 0.15);
        lp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.003, 0.8, 0.1);
        break;
      }
      case 'bleat': {
        const out = this.out(vol * 0.35, pan, 0.8);
        const bp = this.filt('bandpass', 1100, 1.5);
        bp.connect(out);
        const g = ctx.createGain();
        g.connect(bp);
        const o = this.osc('sawtooth', r(320, 380), g, t, 0.65);
        const lfo = this.osc('sine', 9, ctx.createGain(), t, 0.65);
        const lg = ctx.createGain();
        lg.gain.value = 25;
        lfo.disconnect();
        lfo.connect(lg);
        lg.connect(o.frequency);
        o.frequency.linearRampToValueAtTime(r(280, 320), t + 0.6);
        this.env(g.gain, t, 0.04, 1, 0.55);
        break;
      }
      case 'cluck': {
        const out = this.out(vol * 0.3, pan, 0.4);
        for (let i = 0; i < 2; i++) {
          const g = ctx.createGain();
          const st = t + i * 0.11;
          const o = this.osc('square', r(700, 800), g, st, 0.07);
          o.frequency.exponentialRampToValueAtTime(380, st + 0.06);
          const bp = this.filt('bandpass', 1300, 2);
          g.connect(bp);
          bp.connect(out);
          this.env(g.gain, st, 0.003, 1, 0.06);
        }
        break;
      }
      case 'moo': {
        const out = this.out(vol * 0.45, pan, 1.2);
        const lp = this.filt('lowpass', 600, 3);
        lp.frequency.setValueAtTime(300, t);
        lp.frequency.linearRampToValueAtTime(900, t + 0.4);
        lp.frequency.linearRampToValueAtTime(350, t + 1);
        lp.connect(out);
        const g = ctx.createGain();
        g.connect(lp);
        const o = this.osc('sawtooth', r(105, 120), g, t, 1.05);
        o.frequency.linearRampToValueAtTime(r(85, 95), t + 1);
        this.env(g.gain, t, 0.12, 1, 0.9);
        break;
      }
      case 'waaah':
      case 'scream': {
        const out = this.out(vol * 0.35, pan, 1);
        const bp = this.filt('bandpass', name === 'scream' ? 850 : 650, 1.4);
        bp.connect(out);
        const g = ctx.createGain();
        g.connect(bp);
        // a grown-up voice (they used to squeak like mice)
        const f0 = name === 'scream' ? r(240, 300) : r(150, 190);
        const o = this.osc('sawtooth', f0, g, t, 0.85);
        o.frequency.linearRampToValueAtTime(f0 * 0.6, t + 0.8);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 7;
        const lg = ctx.createGain();
        lg.gain.value = 30;
        lfo.connect(lg);
        lg.connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 0.85);
        this.env(g.gain, t, 0.03, 1, 0.8);
        break;
      }
      case 'toot': {
        // kazoo-like death toot: buzzy saw through a bandpass, sliding down
        const out = this.out(vol * 0.4, pan, 1);
        const bp = this.filt('bandpass', 900, 4);
        bp.connect(out);
        const g = ctx.createGain();
        g.connect(bp);
        const o = this.osc('sawtooth', 360, g, t, 0.9);
        o.frequency.setValueAtTime(360, t);
        o.frequency.linearRampToValueAtTime(390, t + 0.15);
        o.frequency.exponentialRampToValueAtTime(140, t + 0.85);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 11;
        const lg = ctx.createGain();
        lg.gain.value = 12;
        lfo.connect(lg);
        lg.connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 0.9);
        this.env(g.gain, t, 0.02, 1, 0.85);
        break;
      }
      case 'sizzle': {
        const out = this.out(vol * 0.3, pan, 1);
        const hp = this.filt('highpass', 4000);
        const g = ctx.createGain();
        this.noiseSrc(hp, t, 0.9, 1.2);
        hp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.05, 0.7, 0.8);
        break;
      }
      case 'zap': {
        const out = this.out(vol * 0.4, pan, 0.5);
        const g = ctx.createGain();
        const o = this.osc('sawtooth', 70, g, t, 0.35);
        const mod = this.osc('square', 37, ctx.createGain(), t, 0.35);
        const mg = ctx.createGain();
        mg.gain.value = 60;
        mod.disconnect();
        mod.connect(mg);
        mg.connect(o.frequency);
        g.connect(out);
        this.env(g.gain, t, 0.002, 1, 0.3);
        const hp = this.filt('highpass', 2500);
        const g2 = ctx.createGain();
        this.noiseSrc(hp, t, 0.3);
        hp.connect(g2);
        g2.connect(out);
        this.env(g2.gain, t, 0.002, 0.6, 0.25);
        break;
      }
      case 'splash':
      case 'freeze': {
        const out = this.out(vol * 0.5, pan, 0.7);
        const bp = this.filt(name === 'freeze' ? 'highpass' : 'lowpass', name === 'freeze' ? 3000 : 1400);
        bp.frequency.setValueAtTime(name === 'freeze' ? 5000 : 2500, t);
        bp.frequency.exponentialRampToValueAtTime(name === 'freeze' ? 2000 : 300, t + 0.5);
        const g = ctx.createGain();
        this.noiseSrc(bp, t, 0.6);
        bp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.01, 0.9, 0.5);
        break;
      }
      case 'throw':
      case 'whoosh':
      case 'fling': {
        const out = this.out(vol * 0.35, pan, 0.4);
        const bp = this.filt('bandpass', 600, 1.5);
        bp.frequency.setValueAtTime(400, t);
        bp.frequency.exponentialRampToValueAtTime(2200, t + 0.25);
        const g = ctx.createGain();
        this.noiseSrc(bp, t, 0.3);
        bp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.05, 0.9, 0.2);
        break;
      }
      case 'hammer': {
        const out = this.out(vol, pan, 0.6);
        const g = ctx.createGain();
        const o = this.osc('sine', 150, g, t, 0.4);
        o.frequency.exponentialRampToValueAtTime(45, t + 0.3);
        g.connect(out);
        this.env(g.gain, t, 0.002, 1.2, 0.35);
        const lp = this.filt('lowpass', 1500);
        const g2 = ctx.createGain();
        this.noiseSrc(lp, t, 0.15);
        lp.connect(g2);
        g2.connect(out);
        this.env(g2.gain, t, 0.001, 0.9, 0.12);
        break;
      }
      case 'pop':
      case 'grab': {
        const out = this.out(vol * 0.4, pan, 0.25);
        const g = ctx.createGain();
        const o = this.osc('sine', name === 'pop' ? 700 : 300, g, t, 0.15);
        o.frequency.exponentialRampToValueAtTime(name === 'pop' ? 180 : 600, t + 0.12);
        g.connect(out);
        this.env(g.gain, t, 0.002, 1, 0.12);
        break;
      }
      case 'gunshot':
      case 'rifle': {
        const out = this.out(vol * (name === 'rifle' ? 0.5 : 0.7), pan, 0.3);
        const bp = this.filt('bandpass', name === 'rifle' ? 1800 : 1200, 0.8);
        const g = ctx.createGain();
        this.noiseSrc(bp, t, 0.2, 1.3);
        bp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.001, 1.2, name === 'rifle' ? 0.08 : 0.14);
        const g2 = ctx.createGain();
        const o = this.osc('square', 180, g2, t, 0.08);
        o.frequency.exponentialRampToValueAtTime(60, t + 0.07);
        g2.connect(out);
        this.env(g2.gain, t, 0.001, 0.6, 0.07);
        break;
      }
      case 'rocket': {
        const out = this.out(vol * 0.6, pan, 1);
        const bp = this.filt('bandpass', 500, 0.7);
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.exponentialRampToValueAtTime(1600, t + 0.6);
        const g = ctx.createGain();
        this.noiseSrc(bp, t, 0.9);
        bp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.02, 1, 0.8);
        break;
      }
      case 'laser': {
        const out = this.out(vol * 0.25, pan, 0.2);
        const g = ctx.createGain();
        const o = this.osc('sawtooth', r(880, 990), g, t, 0.13);
        o.frequency.exponentialRampToValueAtTime(r(600, 700), t + 0.12);
        g.connect(out);
        this.env(g.gain, t, 0.005, 0.6, 0.12);
        break;
      }
      case 'crackle': {
        // a crackle of burning wood: a very short band-passed click
        const out = this.out(vol * 0.5, pan, 0.08);
        const bp = this.filt('bandpass', r(1500, 4500), 2);
        bp.connect(out);
        const g = ctx.createGain();
        g.connect(bp);
        this.noiseSrc(g, t, 0.05, r(0.8, 1.6));
        this.env(g.gain, t, 0.001, 1, r(0.01, 0.04));
        break;
      }
      case 'squeak': {
        const out = this.out(vol * 0.35, pan, 0.3);
        const g = ctx.createGain();
        g.connect(out);
        const o = this.osc('square', 1400, g, t, 0.25);
        o.frequency.exponentialRampToValueAtTime(2600, t + 0.08);
        o.frequency.exponentialRampToValueAtTime(900, t + 0.22);
        this.env(g.gain, t, 0.01, 0.6, 0.22);
        break;
      }
      case 'piano': {
        // a last, slightly out-of-tune chord
        const out = this.out(vol * 0.35, pan, 2.6);
        for (const fr of [130.8, 164.8, 196, 246.9, 311]) {
          const g = ctx.createGain();
          g.connect(out);
          this.osc('triangle', fr * r(0.99, 1.01), g, t, 2.5);
          this.env(g.gain, t, 0.01, 0.5, 2.4);
        }
        break;
      }
      case 'kaching': {
        const out = this.out(vol * 0.3, pan, 0.4);
        for (const [fr, dt] of [[1800, 0], [2400, 0.06]] as const) {
          const g = ctx.createGain();
          g.connect(out);
          this.osc('sine', fr, g, t + dt, 0.3);
          this.env(g.gain, t + dt, 0.005, 0.8, 0.25);
        }
        break;
      }
      case 'buzz': {
        const out = this.out(vol * 0.2, pan, 0.5);
        const g = ctx.createGain();
        g.connect(out);
        const o = this.osc('sawtooth', r(210, 260), g, t, 0.45);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 18;
        const lg = ctx.createGain();
        lg.gain.value = 25;
        lfo.connect(lg);
        lg.connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 0.45);
        this.env(g.gain, t, 0.05, 0.6, 0.4);
        break;
      }
      case 'engine': {
        const out = this.out(vol * 0.25, pan, 0.4);
        const lp = this.filt('lowpass', 500, 1);
        lp.connect(out);
        const g = ctx.createGain();
        g.connect(lp);
        this.osc('sawtooth', r(55, 75), g, t, 0.35);
        this.env(g.gain, t, 0.03, 0.7, 0.3);
        break;
      }
      case 'horn': {
        const out = this.out(vol * 0.35, pan, 0.6);
        for (const fr of [415, 520]) {
          const g = ctx.createGain();
          g.connect(out);
          this.osc('square', fr, g, t, 0.5);
          this.env(g.gain, t, 0.01, 0.4, 0.45);
        }
        break;
      }
      case 'hey': {
        // a policeman's gruff shout ("HEY!"): low buzzy voice through two vowel formants
        const out = this.out(vol * 0.5, pan, 0.5);
        const f1 = this.filt('bandpass', 500, 5), f2 = this.filt('bandpass', 1150, 6);
        f1.connect(out);
        f2.connect(out);
        const g = ctx.createGain();
        g.connect(f1);
        g.connect(f2);
        const o = this.osc('sawtooth', r(95, 110), g, t, 0.4);
        o.frequency.linearRampToValueAtTime(r(120, 135), t + 0.08);
        o.frequency.linearRampToValueAtTime(r(78, 88), t + 0.38);
        this.env(g.gain, t, 0.02, 1, 0.35);
        break;
      }
      case 'shriek': {
        // a human scream: a high wavering voice with a breathy edge
        const out = this.out(vol * 0.3, pan, 1.3);
        const f1 = this.filt('bandpass', r(650, 800), 3), f2 = this.filt('bandpass', r(1700, 2100), 4);
        f1.connect(out);
        f2.connect(out);
        const g = ctx.createGain();
        g.connect(f1);
        g.connect(f2);
        const f0 = r(230, 340);
        const o = this.osc('sawtooth', f0 * 0.8, g, t, 1.2);
        o.frequency.linearRampToValueAtTime(f0 * 1.15, t + 0.15);
        o.frequency.linearRampToValueAtTime(f0, t + 0.7);
        o.frequency.linearRampToValueAtTime(f0 * 0.7, t + 1.15);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = r(5.5, 8);
        const lg = ctx.createGain();
        lg.gain.value = f0 * 0.05;
        lfo.connect(lg);
        lg.connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 1.2);
        const ng = ctx.createGain();
        ng.gain.value = 0.25;
        ng.connect(f2);
        this.noiseSrc(ng, t, 1.1, 1);
        this.env(g.gain, t, 0.05, 1, 1.1);
        break;
      }
      case 'moan': {
        const out = this.out(vol * 0.35, pan, 1.1);
        const bp = this.filt('bandpass', 500, 3);
        bp.connect(out);
        const g = ctx.createGain();
        g.connect(bp);
        const o = this.osc('sawtooth', r(110, 140), g, t, 1);
        o.frequency.linearRampToValueAtTime(r(80, 95), t + 0.9);
        this.env(g.gain, t, 0.15, 0.9, 0.85);
        break;
      }
      case 'blub': {
        const out = this.out(vol * 0.5, pan, 0.4);
        for (let i = 0; i < 3; i++) {
          const g = ctx.createGain();
          const st = t + i * 0.09;
          const o = this.osc('sine', r(220, 320), g, st, 0.12);
          o.frequency.exponentialRampToValueAtTime(r(500, 700), st + 0.1);
          g.connect(out);
          this.env(g.gain, st, 0.005, 0.8, 0.1);
        }
        break;
      }
      case 'slash': {
        const out = this.out(vol * 0.45, pan, 0.3);
        const hp = this.filt('highpass', 2500);
        hp.frequency.setValueAtTime(1500, t);
        hp.frequency.exponentialRampToValueAtTime(6000, t + 0.15);
        const g = ctx.createGain();
        this.noiseSrc(hp, t, 0.2);
        hp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.01, 1, 0.15);
        break;
      }
      case 'clang': {
        const out = this.out(vol * 0.45, pan, 0.8);
        for (const fq of [r(1100, 1300), r(2500, 2900), r(3900, 4300)]) {
          const g = ctx.createGain();
          this.osc('triangle', fq, g, t, 0.7);
          g.connect(out);
          this.env(g.gain, t, 0.001, 0.5, 0.6);
        }
        break;
      }
      case 'foom': {
        const out = this.out(vol * 0.8, pan, 0.9);
        const lp = this.filt('lowpass', 600);
        lp.frequency.setValueAtTime(2500, t);
        lp.frequency.exponentialRampToValueAtTime(200, t + 0.7);
        const g = ctx.createGain();
        this.noiseSrc(lp, t, 0.8, 0.7);
        lp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.02, 1.1, 0.7);
        break;
      }
      case 'taser': {
        const out = this.out(vol * 0.35, pan, 0.5);
        const g = ctx.createGain();
        const o = this.osc('square', 55, g, t, 0.45);
        const mod = this.osc('square', 23, ctx.createGain(), t, 0.45);
        const mg = ctx.createGain();
        mg.gain.value = 40;
        mod.disconnect();
        mod.connect(mg);
        mg.connect(o.frequency);
        g.connect(out);
        this.env(g.gain, t, 0.002, 0.8, 0.4);
        break;
      }
      case 'tweet': {
        const out = this.out(vol * 0.25, pan, 0.4);
        for (let i = 0; i < 2; i++) {
          const g = ctx.createGain();
          const st = t + i * 0.12;
          const o = this.osc('sine', 3200, g, st, 0.09);
          o.frequency.setValueAtTime(r(2800, 3300), st);
          o.frequency.exponentialRampToValueAtTime(r(4200, 4800), st + 0.08);
          g.connect(out);
          this.env(g.gain, st, 0.005, 0.7, 0.07);
        }
        break;
      }
      case 'crumble': {
        const out = this.out(vol * 0.4, pan, 0.6);
        const lp = this.filt('lowpass', 1200);
        const g = ctx.createGain();
        for (let i = 0; i < 4; i++) this.noiseSrc(lp, t + i * 0.06 + r(0, 0.03), 0.08, 0.6);
        lp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.01, 0.7, 0.4);
        break;
      }
      case 'spore': {
        const out = this.out(vol * 0.35, pan, 0.6);
        const lp = this.filt('lowpass', 800);
        const g = ctx.createGain();
        this.noiseSrc(lp, t, 0.5, 0.5);
        lp.connect(g);
        g.connect(out);
        this.env(g.gain, t, 0.08, 0.8, 0.4);
        break;
      }
    }
  }
}
