/**
 * RPG-style messages: the story, what characters say, secrets, finds and hints wait in a box at
 * the top of the screen until the player taps it (then the next one shows). `version` changes when
 * the shown message changes, so the HUD updates its DOM only then.
 */
export interface DialogMsg {
  who: string;
  text: string;
}

/** no more than this many waiting (the oldest extra ones are dropped) */
export const DIALOG_MAX = 12;

export class Dialog {
  readonly queue: DialogMsg[] = [];
  version = 0;

  say(who: string, text: string): void {
    // the same line twice in a row is not worth a second tap
    const last = this.queue[this.queue.length - 1];
    if (last && last.who === who && last.text === text) return;
    if (this.queue.length >= DIALOG_MAX) this.queue.splice(1, 1);
    this.queue.push({ who, text });
    if (this.queue.length === 1) this.version++;
    else this.version++; // the "n more" count changed
  }

  get current(): DialogMsg | null {
    return this.queue[0] ?? null;
  }

  get open(): boolean {
    return this.queue.length > 0;
  }

  /** The player tapped the box: on to the next message. */
  next(): void {
    if (this.queue.length === 0) return;
    this.queue.shift();
    this.version++;
  }

  clear(): void {
    this.queue.length = 0;
    this.version++;
  }
}
