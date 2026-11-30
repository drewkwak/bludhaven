import { expect, test } from "bun:test";

test("the you-are-here dot follows the phone while the page shows, and stops when asked", async () => {
  const listeners: Record<string, () => void> = {};
  let watching = 0;
  let send: ((p: { coords: { longitude: number; latitude: number; accuracy: number } }) => void) | null = null;
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    document: {
      hidden: false,
      addEventListener: (k: string, f: () => void) => (listeners[k] = f),
      removeEventListener: () => {},
    },
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      geolocation: { watchPosition: (ok: typeof send) => ((send = ok), ++watching), clearWatch: () => (watching = 0) },
    },
  });
  const m = await import("../src/lib/me");
  m.startLocating({ lon: -73.98, lat: 40.73, acc: 30 });
  expect(watching).toBe(1);
  send!({ coords: { longitude: -73.981, latitude: 40.734, accuracy: 12 } });
  // Hidden: the watch stops; back: it starts again.
  (globalThis.document as { hidden: boolean }).hidden = true;
  listeners.visibilitychange!();
  expect(watching).toBe(0);
  (globalThis.document as { hidden: boolean }).hidden = false;
  listeners.visibilitychange!();
  expect(watching).toBe(1);
  // Only a flag is kept, never the position.
  expect([...store.values()].join()).toBe("1");
  m.stopLocating();
  expect(watching).toBe(0);
  expect(store.size).toBe(0);
});
