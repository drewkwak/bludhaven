// After a deploy, a tab opened on the previous build asks for code-split files by their old hashed
// names. The Worker keeps every build's files (server.ts serves /assets/ misses from the bucket), so
// this is the second line: when a chunk still fails to load, reload once onto the new build. The URL
// holds the view, so the reload lands on the same view. Once per 30 seconds, so it never loops.

const CHUNK =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading chunk \S+ failed/i;
const KEY = "bh-chunk-reload";

export const isChunkError = (e: unknown): boolean => CHUNK.test(e instanceof Error ? e.message : String(e));

/** Reloads the page unless it already did in the last 30 seconds. True when a reload started. */
export function reloadOnce(
  now = Date.now(),
  store: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.sessionStorage,
  reload = () => location.reload(),
): boolean {
  try {
    if (!store || now - Number(store.getItem(KEY) ?? 0) < 30_000) return false;
    store.setItem(KEY, String(now));
  } catch {
    return false;
  }
  reload();
  return true;
}

/** Vite's own signal for a dynamic import whose file is gone: reload instead of breaking. */
export function watchStaleChunks() {
  const on = (e: Event) => {
    if (reloadOnce()) e.preventDefault();
  };
  addEventListener("vite:preloadError", on);
  return () => removeEventListener("vite:preloadError", on);
}
