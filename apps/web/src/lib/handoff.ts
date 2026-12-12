// A question typed on a page outside the workspace (/b, /z, /t, /n) is answered in the workspace,
// about the page it was typed on: the page hands over `/#ask=<question>&on=<bbl:…|zip:…>&label=<name>`
// and the workspace reads it once on load. A hash, so nothing about it reaches the server or the logs.
// `?via=page` (no question in it) tells the server-drawn workspace to show "Searching…" rather than
// the home guide while the question finds its page (otherwise a search from a report flashes the home page).

export interface Here {
  ref: string;
  label: string;
}
export interface Handoff {
  q: string;
  here?: Here;
}

const PAGE_RE: [RegExp, string][] = [
  [/^\/b\/(\d{10})\b/, "bbl"],
  [/^\/z\/(\d{5})\b/, "zip"],
  [/^\/t\/(\d{11})\b/, "tract"],
  [/^\/n\/([A-Z]{2}\d{2,4})\b/, "nta"],
];
/** The search key a hand-off arrives with. */
export const VIA = "via";
const REF_RE = /^(bbl|zip|tract|nta):[A-Za-z0-9]{1,12}$/;

/** The place a page is about, from its path: "bbl:1008350041" for /b/1008350041. */
export function hereOf(path: string): string | undefined {
  // A page in another language ("/es/b/…") is the same place: without this, a question typed on a
  // Spanish building page lost the building, and its search list led with the wrong example.
  const bare = path.replace(/^\/[a-z]{2}(?:-[a-z]{4})?(?=\/)/, "");
  for (const [re, kind] of PAGE_RE) {
    const m = re.exec(bare);
    if (m) return `${kind}:${m[1]}`;
  }
  return undefined;
}

export function handoffHref(q: string, here?: Here): string {
  const p = new URLSearchParams({ ask: q.trim() });
  if (here && REF_RE.test(here.ref)) {
    p.set("on", here.ref);
    p.set("label", here.label.slice(0, 80));
  }
  return `/?${VIA}=page#${p}`;
}

export function readHandoff(hash: string): Handoff | undefined {
  if (!hash.startsWith("#ask=")) return undefined;
  const p = new URLSearchParams(hash.slice(1));
  const q = p.get("ask")?.trim().slice(0, 300);
  if (!q) return undefined;
  const on = p.get("on");
  return on && REF_RE.test(on) ? { q, here: { ref: on, label: (p.get("label") ?? "").slice(0, 80) } } : { q };
}

/** A question about the place it was asked from: "this building", "my block", "here", "who owns it", "is this a good building" (QA-94). */
export const asksHere = (q: string) =>
  /\b(this|that|my|our|the) (building|address|apartment|apt|block|street|landlord|owner|place|zip(?: code)?|neighbou?rhood|area|tract)\b|\b(is|was) (this|it) (an? |the )?(\w+ ){0,2}(building|apartment|apt|place|landlord)\b|\bnext door\b|\bhere\b|\bnearby\b|\bwho owns (it|this)\b|\b(is|was|are|does|did) (this|it|here) [a-z]+|\bshould i (rent|live|move|sign|take) (here|this|it)\b|\bnearest (subway|train|station|school)\b/i.test(
    q,
  );
