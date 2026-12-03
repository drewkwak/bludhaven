// What a slow tap hit, for the INP beacon (listen.ts): a kind of control in a kind of area, and the
// bundle file whose script ran longest. Never the element's text, label or a record id.

/** What an element looks like from outside, for INP: `aside#panel>button`, `application>canvas`. */
export interface TargetLike {
  tagName: string;
  id?: string;
  getAttribute(name: string): string | null;
  closest(selector: string): TargetLike | null;
}
const CONTROL =
  "button,a,input,select,textarea,summary,label,[role=button],[role=option],[role=tab],[role=switch],[role=checkbox],[role=slider],[role=menuitem],[role=link]";
const AREA =
  "[role=application],[role=dialog],[role=listbox],[role=combobox],[role=toolbar],[role=tablist],[role=search],nav,header,main,aside,footer,form,[role=region]";
const kind = (e: TargetLike) => (e.getAttribute("role") || e.tagName).toLowerCase();
/** An id is kept only when it reads like a fixed name (letters and dashes), so no place or record id rides along. */
const fixedId = (e: TargetLike) => (e.id && /^[a-z][a-z-]{0,23}$/.test(e.id) ? `#${e.id}` : "");

export function targetLabel(el: TargetLike | null): string | undefined {
  if (!el || typeof el.closest !== "function") return undefined;
  const control = el.closest(CONTROL) ?? el;
  const area = control.closest(AREA);
  const here = kind(control);
  const label = area && area !== control ? `${kind(area)}${fixedId(area)}>${here}` : here;
  return label.replace(/[^a-z#>-]/g, "").slice(0, 60) || undefined;
}

/**
 * What moved in the largest layout shift (CLS): the element and its parent in the kind of area,
 * `main>section>div`. Shifted blocks are rarely controls, so two levels say more than the control does.
 */
export function shiftLabel(el: TargetLike & { parentElement?: TargetLike | null } | null): string | undefined {
  if (!el || typeof el.closest !== "function") return undefined;
  const area = el.closest(AREA);
  const up = el.parentElement && el.parentElement !== area ? el.parentElement : null;
  const parts = [area && area !== el ? `${kind(area)}${fixedId(area)}` : "", up ? kind(up) : "", kind(el)].filter(Boolean);
  return parts.join(">").replace(/[^a-z#>-]/g, "").slice(0, 60) || undefined;
}

/** `/assets/RentMap-C0ygYNBJ.js` → `RentMap`: the chunk, not its build. */
export function scriptName(url: string | undefined): string | undefined {
  const file = (url ?? "").split(/[?#]/)[0]!.split("/").pop() ?? "";
  const name = file.replace(/\.m?js$/, "").replace(/-[A-Za-z0-9_]{8}$/, "");
  return /^[A-Za-z0-9_.-]{1,40}$/.test(name) ? name : undefined;
}

/** True when the page was hidden at some moment between a tap and its next paint. A hidden tab paints
 * nothing, so that wait is time spent in the background, not time the visitor watched. */
export const hiddenDuring = (start: number, end: number, hidden: readonly number[]) => hidden.some((t) => t >= start && t <= end);
