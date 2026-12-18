// Key timing for one browser connection. The browser says what the user means;
// this decides when each press and release goes out.
//
// Key sequences run one at a time, in order, with a gap between them, so two
// actions never overlap on the display. A held control repeats taps until it
// is ended, its time limit passes, or the connection closes.

export type SendKey = (keycode: number, press: 0 | 1) => Promise<void>;

/** Pause after each release before the next press. */
export const GAP_MS = 50;
/** Time between repeated taps of a held control. */
export const REPEAT_MS = 150;
/** A held control stops repeating after this long even without `hold_end`. */
export const HOLD_LIMIT_MS = 5000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface Press {
  /** Resolves when the press is written; rejects if it could not be. */
  readonly written: Promise<void>;
  /** Settles when the release is written and the gap after it has passed. */
  readonly done: Promise<void>;
}

export class KeyRunner {
  private readonly send: SendKey;
  private queue: Promise<void> = Promise.resolve();
  private readonly down = new Set<number>();
  private readonly holds = new Map<string, { stopped: boolean }>();
  private closed = false;

  constructor(send: SendKey) {
    this.send = send;
  }

  /** Queue a press of `keycode`, released after `holdMs`. */
  press(keycode: number, holdMs: number): Press {
    let markWritten!: () => void;
    let markFailed!: (err: unknown) => void;
    const written = new Promise<void>((resolve, reject) => {
      markWritten = resolve;
      markFailed = reject;
    });
    const done = this.queue.then(async () => {
      if (this.closed) throw new Error("connection closed");
      await this.send(keycode, 1);
      this.down.add(keycode);
      markWritten();
      await sleep(holdMs);
      await this.release(keycode);
      await sleep(GAP_MS);
    });
    done.catch(markFailed);
    // The next sequence waits for this one whether it worked or not.
    this.queue = done.catch(() => {});
    return { written, done };
  }

  /**
   * Start repeating taps of `keycode` under `name`, replacing any hold of the same name.
   * Returns the first tap.
   */
  startHold(name: string, keycode: number, tapMs: number): Press {
    this.endHold(name);
    const hold = { stopped: false };
    this.holds.set(name, hold);
    const until = Date.now() + HOLD_LIMIT_MS;
    const first = this.press(keycode, tapMs);
    const repeat = async (tap: Press) => {
      await tap.done.catch(() => {});
      await sleep(REPEAT_MS);
      if (hold.stopped || this.closed || Date.now() >= until) {
        if (this.holds.get(name) === hold) this.holds.delete(name);
        return;
      }
      repeat(this.press(keycode, tapMs));
    };
    repeat(first);
    return first;
  }

  endHold(name: string): void {
    const hold = this.holds.get(name);
    if (!hold) return;
    hold.stopped = true;
    this.holds.delete(name);
  }

  /** Stop all holds, release every key still down, and refuse further presses. */
  async close(): Promise<void> {
    this.closed = true;
    for (const hold of this.holds.values()) hold.stopped = true;
    this.holds.clear();
    for (const keycode of [...this.down]) await this.release(keycode).catch(() => {});
  }

  private async release(keycode: number): Promise<void> {
    if (!this.down.delete(keycode)) return;
    await this.send(keycode, 0);
  }
}
