import { useRef } from "react";

/** A value that may still be loading: `get` resolves at once once it is there, when it arrives, or with undefined after `wait` ms. */
export function arrival<T>() {
  let now: T | undefined;
  const waiting: ((v: T | undefined) => void)[] = [];
  return {
    set(v: T | undefined) {
      now = v;
      if (v !== undefined) for (const done of waiting.splice(0)) done(v);
    },
    get(wait: number): Promise<T | undefined> {
      if (now !== undefined) return Promise.resolve(now);
      return new Promise((done) => {
        waiting.push(done);
        setTimeout(() => done(now), wait);
      });
    },
  };
}

/**
 * The value as a promise of it. A search sent before the places were read waits for them rather than
 * reading "Queens" as a place it doesn't know (QA-465).
 */
export function useArrived<T>(value: T | undefined, wait: number): () => Promise<T | undefined> {
  const a = useRef(arrival<T>()).current;
  a.set(value);
  return () => a.get(wait);
}
