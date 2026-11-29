const t0 = performance.now();
export const log = (...a: unknown[]) =>
  console.log(
    `[${((performance.now() - t0) / 1000).toFixed(1).padStart(6)}s]`,
    ...a,
  );
