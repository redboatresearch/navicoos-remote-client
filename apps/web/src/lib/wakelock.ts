/**
 * Keeps the screen on while it is wanted (video is playing) and the page is visible. The
 * browser drops a wake lock whenever the page is hidden, so it is asked for again when
 * the page becomes visible. Where the Screen Wake Lock API is missing, or a request is
 * refused, nothing happens.
 */

/** The parts of `navigator` and `document` used here, so tests can pass stand-ins. */
export interface WakeLockEnv {
  readonly wakeLock?: { request(type: "screen"): Promise<WakeLockSentinel> };
  readonly visible: () => boolean;
}

export class ScreenWake {
  #env: WakeLockEnv;
  #wanted = false;
  #sentinel: WakeLockSentinel | null = null;
  #pending = false;

  constructor(env: WakeLockEnv) {
    this.#env = env;
  }

  /** True while a wake lock is held. */
  get held(): boolean {
    return this.#sentinel !== null;
  }

  /** Want the screen kept on, or not. */
  set(wanted: boolean): void {
    this.#wanted = wanted;
    this.#update();
  }

  /** Call on `visibilitychange`. */
  visibilityChanged(): void {
    this.#update();
  }

  #update(): void {
    const want = this.#wanted && this.#env.visible();
    if (!want && this.#sentinel) {
      const s = this.#sentinel;
      this.#sentinel = null;
      s.release().catch(() => {});
    } else if (want && !this.#sentinel && !this.#pending && this.#env.wakeLock) {
      this.#pending = true;
      this.#env.wakeLock.request("screen").then(
        (s) => {
          this.#pending = false;
          s.addEventListener("release", () => {
            if (this.#sentinel === s) this.#sentinel = null;
          });
          this.#sentinel = s;
          // Wanted no longer, or hidden, while the request was out.
          this.#update();
        },
        () => {
          this.#pending = false;
        },
      );
    }
  }
}
