import { expect, test } from "vitest";
import { ScreenWake } from "./wakelock.ts";

/** A stand-in for the browser: counts requests and lets a test release the lock. */
function fakeEnv() {
  const env = {
    visible: true,
    requests: 0,
    released: 0,
    refuse: false,
    sentinels: [] as EventTarget[],
  };
  const wakeLock = {
    request: async () => {
      env.requests++;
      if (env.refuse) throw new Error("NotAllowedError");
      const s = new EventTarget() as EventTarget & { release(): Promise<void> };
      s.release = async () => {
        env.released++;
        s.dispatchEvent(new Event("release"));
      };
      env.sentinels.push(s);
      return s as unknown as WakeLockSentinel;
    },
  };
  return { env, wake: new ScreenWake({ wakeLock, visible: () => env.visible }) };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test("holds the lock while wanted and releases it when not", async () => {
  const { env, wake } = fakeEnv();
  wake.set(true);
  wake.set(true);
  await tick();
  expect(env.requests).toBe(1);
  expect(wake.held).toBe(true);
  wake.set(false);
  await tick();
  expect(env.released).toBe(1);
  expect(wake.held).toBe(false);
});

test("asks again when the page comes back after the browser dropped the lock", async () => {
  const { env, wake } = fakeEnv();
  wake.set(true);
  await tick();
  // The browser releases the lock itself when the page is hidden.
  env.visible = false;
  env.sentinels[0]?.dispatchEvent(new Event("release"));
  wake.visibilityChanged();
  await tick();
  expect(wake.held).toBe(false);
  expect(env.requests).toBe(1);
  env.visible = true;
  wake.visibilityChanged();
  await tick();
  expect(env.requests).toBe(2);
  expect(wake.held).toBe(true);
});

test("does not ask while hidden, and releases a lock granted after it stopped being wanted", async () => {
  const { env, wake } = fakeEnv();
  env.visible = false;
  wake.set(true);
  await tick();
  expect(env.requests).toBe(0);
  env.visible = true;
  wake.set(true);
  wake.set(false);
  await tick();
  expect(env.requests).toBe(1);
  expect(env.released).toBe(1);
  expect(wake.held).toBe(false);
});

test("does nothing where the API is missing or the request is refused", async () => {
  const none = new ScreenWake({ visible: () => true });
  none.set(true);
  await tick();
  expect(none.held).toBe(false);

  const { env, wake } = fakeEnv();
  env.refuse = true;
  wake.set(true);
  await tick();
  expect(wake.held).toBe(false);
});
