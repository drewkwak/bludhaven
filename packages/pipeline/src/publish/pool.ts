/** Map with at most `n` requests in flight, results in input order (R2 calls are latency-bound). */
export async function pool<T, R>(xs: readonly T[], f: (x: T) => Promise<R>, n = 32): Promise<R[]> {
  const out: R[] = Array.from({ length: xs.length });
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (next < xs.length) {
        const i = next++;
        out[i] = await f(xs[i]!);
      }
    }),
  );
  return out;
}
