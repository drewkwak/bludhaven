// Meaning-based dataset search for Ask (tech radar pick 4). The keyword score finds a narrower
// (tier 2) dataset only when the question shares its words, so "where can I charge an electric car"
// never reached the EV station sets. Each dataset card is embedded once per catalog version with
// EmbeddingGemma 2 on Workers AI, kept in memory and in the Workers cache, and a question is one
// more embedding call. Every failure falls back to the keyword score.
import type { AskCatalog, AskDataset } from "./catalog";

export const EMBED_MODEL = "@cf/google/embeddinggemma-2";
/** Matryoshka truncation: the first 256 of 768 dimensions, renormalized. */
const DIM = 256;
/** Texts per embedding call. */
const BATCH = 96;
/** A question waits at most this long for its own embedding before the keyword score answers. */
export const QUERY_TIMEOUT_MS = 600;

/** Embeds texts, one vector each, in order. */
export type Embed = (texts: string[]) => Promise<number[][]>;

/** EmbeddingGemma 2 takes `{ input }` and answers `{ data: [{ embedding }] }`; older embedding
 * models answer `{ data: number[][] }`. Either way, one vector per text, in order. */
export function vectorsOf(out: unknown, n: number): number[][] {
  const data = (out as { data?: unknown[] } | undefined)?.data;
  if (!Array.isArray(data) || data.length !== n)
    throw new Error("embedding: unexpected response");
  return data.map((x) =>
    Array.isArray(x)
      ? (x as number[])
      : ((x as { embedding?: number[] }).embedding ?? []),
  );
}

/** The Workers AI binding as an Embed, through the AI Gateway like every other Ask call. */
export function embedderFor(
  ai: { run: (model: never, input: never, opts?: never) => Promise<unknown> },
  gateway?: string,
): Embed {
  return async (texts) =>
    vectorsOf(
      await ai.run(
        EMBED_MODEL as never,
        { input: texts } as never,
        { gateway: { id: gateway || "default" } } as never,
      ),
      texts.length,
    );
}

/** What a dataset's card says, for the embedding: its name, what it counts, its note and its kinds. */
export function cardText(d: AskDataset): string {
  const kinds = d.categories
    .slice(0, 24)
    .map((c) => c.label.toLowerCase())
    .join(", ");
  return `title: ${d.name} | text: ${d.name}. Counts ${d.noun}${d.note ? `. ${d.note}` : ""}${d.words.length ? `. People say ${d.words.slice(0, 8).join(", ")}` : ""}${kinds ? `. Kinds: ${kinds}` : ""}`;
}

/** EmbeddingGemma's retrieval prompt for a search query. */
export const queryText = (q: string) =>
  `task: search result | query: ${q.slice(0, 300)}`;

/** The first DIM dimensions, unit length. */
export function truncate(v: readonly number[]): Float32Array {
  const out = new Float32Array(DIM);
  let n = 0;
  for (let i = 0; i < DIM; i++) {
    const x = v[i] ?? 0;
    out[i] = x;
    n += x * x;
  }
  const s = n > 0 ? 1 / Math.sqrt(n) : 0;
  for (let i = 0; i < DIM; i++) out[i]! *= s;
  return out;
}

export interface CardVectors {
  ids: string[];
  m: Float32Array;
}

const memo = new Map<string, Promise<CardVectors>>();
const CACHE_ORIGIN = "https://ask-vectors.internal";

/** Every dataset card's vector, built once per catalog version (memory, then the Workers cache). */
export function cardVectors(
  cat: AskCatalog,
  embed: Embed,
): Promise<CardVectors> {
  const key = `${EMBED_MODEL}|${DIM}|${cat.version}`;
  let p = memo.get(key);
  if (!p) {
    p = build(cat, embed, key);
    p.catch(() => memo.delete(key));
    memo.set(key, p);
    // One catalog version at a time.
    for (const k of memo.keys()) if (k !== key) memo.delete(k);
  }
  return p;
}

async function build(
  cat: AskCatalog,
  embed: Embed,
  key: string,
): Promise<CardVectors> {
  const ids = cat.datasets.map((d) => d.id);
  const cache =
    typeof caches !== "undefined"
      ? (caches as unknown as { default?: Cache }).default
      : undefined;
  const url = `${CACHE_ORIGIN}/${encodeURIComponent(key)}`;
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) {
    const { ids: cachedIds, b64 } = (await hit.json()) as {
      ids: string[];
      b64: string;
    };
    if (cachedIds.join("\n") === ids.join("\n"))
      return {
        ids,
        m: new Float32Array(
          Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer,
        ),
      };
  }
  const texts = cat.datasets.map(cardText);
  const m = new Float32Array(ids.length * DIM);
  const batches: Promise<void>[] = [];
  for (let at = 0; at < texts.length; at += BATCH) {
    const start = at;
    batches.push(
      embed(texts.slice(start, start + BATCH)).then((vs) =>
        vs.forEach((v, i) => m.set(truncate(v), (start + i) * DIM)),
      ),
    );
  }
  await Promise.all(batches);
  if (cache) {
    let s = "";
    const bytes = new Uint8Array(m.buffer);
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    await cache
      .put(
        url,
        new Response(JSON.stringify({ ids, b64: btoa(s) }), {
          headers: {
            "cache-control": "public, max-age=86400",
            "content-type": "application/json",
          },
        }),
      )
      .catch(() => {});
  }
  return { ids, m };
}

/** Cosine similarity of the question to every card, best first. */
export function rank(cards: CardVectors, qv: Float32Array): [string, number][] {
  const out: [string, number][] = [];
  for (let r = 0; r < cards.ids.length; r++) {
    let s = 0;
    const o = r * DIM;
    for (let i = 0; i < DIM; i++) s += cards.m[o + i]! * qv[i]!;
    out.push([cards.ids[r]!, s]);
  }
  return out.sort((a, b) => b[1] - a[1]);
}

/** The question's similarity to every dataset, or undefined when embedding fails or is slow. */
export async function similar(
  cat: AskCatalog,
  embed: Embed | undefined,
  q: string,
  timeoutMs = QUERY_TIMEOUT_MS,
): Promise<[string, number][] | undefined> {
  if (!embed) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<undefined>((r) => {
    timer = setTimeout(() => r(undefined), timeoutMs);
  });
  try {
    const work = Promise.all([
      cardVectors(cat, embed),
      embed([queryText(q)]),
    ]).then(([cards, [v]]) => rank(cards, truncate(v ?? [])));
    return await Promise.race([work, slow]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
