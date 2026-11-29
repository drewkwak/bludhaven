// Reads published files (C4) in the browser, from same-origin /pub. The server reads through
// pub.server.ts.
import { decodeCube, type Cube } from "@bludhaven/schema";

export function pubFetch(path: string): Promise<Response> {
  return fetch(`/pub/${path}`);
}

const memo = new Map<string, Promise<unknown>>();
function once<T>(key: string, f: () => Promise<T>): Promise<T> {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) {
    p = f().catch((e) => {
      memo.delete(key);
      throw e;
    });
    memo.set(key, p);
  }
  return p;
}

export const pubJson = <T>(path: string) =>
  once(path, async () => {
    const r = await pubFetch(path);
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return (await r.json()) as T;
  });

export const pubCube = (path: string) =>
  once<Cube>(path, async () => {
    const r = await pubFetch(path);
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    return decodeCube(await r.arrayBuffer());
  });

export const peekCube = async (path: string) =>
  memo.has(path) ? pubCube(path) : undefined;
