// The page template every dossier page shares (/b, /t, /n, /z): a top bar with the trail back up
// to the city, an identity block, a lede that states the answer in a sentence, and sections, each
// with its caption and source. A wide main column carries the strip and the rent chart; a narrow
// column carries the connected things (owner, other buildings, the places it sits inside).
import { openPage } from "../../lib/instantLinks";
import * as stylex from "@stylexjs/stylex";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { SuggestLink } from "../shell/SuggestLink";
import { DonateLink } from "../money/DonateLink";
import { Logo } from "../brand/Logo";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { EXAMPLES_ID, exampleRows, type ExampleRow } from "../../lib/examples";
import { addRecent, clearRecent, removeRecent, useRecent } from "../../lib/recent";
import { handoffHref, hereOf } from "../../lib/handoff";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { mark311 } from "../../lib/pill311";
import { GlideGroup, part } from "@bludhaven/ui";
import { localHref } from "../../lib/i18n";
import { useFitPlaceholder } from "../../lib/fitPlaceholder";
import { m } from "../../paraglide/messages.js";

// The same list as the app's own search box (recent searches, then examples led by this page's place),
// loaded when the box is first focused.
const Examples = lazy(() => import("../search/Examples").then((x) => ({ default: x.Examples })));
// While typing: the addresses, places and businesses the words match, as under the map's box.
const PageSuggest = lazy(() => import("../search/PageSuggest").then((x) => ({ default: x.PageSuggest })));

export interface Crumb { href?: string; label: string }

export function DossierPage({ trail, kind, id, title, where, near, lede, actions, main, side }: {
  trail: Crumb[]; kind: string; id?: string; title: string; where?: ReactNode;
  /** Right under the address, above the lede: the one link a reader may have come for (a business's building). */
  near?: ReactNode;
  lede: ReactNode; actions?: ReactNode; main: ReactNode; side: ReactNode;
}) {
  return (
    <div data-scroll="page" {...stylex.props(s.page)}>
      <TopBar trail={trail} />
      <main {...stylex.props(part.doc, s.main, s.cols)}>
        <section {...stylex.props(s.ident)}>
          <div {...stylex.props(s.ty)}><span>{kind}</span>{id ? <span {...stylex.props(s.id)}>{id}</span> : null}</div>
          <h1 {...stylex.props(s.h1)}>{title}</h1>
          {where ? <div {...stylex.props(s.where)}>{where}</div> : null}
          {near}
          <p {...stylex.props(s.lede)}>{lede}</p>
          {actions ? <div {...stylex.props(s.actions)}>{actions}</div> : null}
        </section>
        <div {...stylex.props(s.mainCol)}>{main}</div>
        <aside {...stylex.props(s.side)}>{side}</aside>
      </main>
    </div>
  );
}

// `plain`: a suggestion picked from the list (an address, a place), searched as itself rather than
// as a question about this page's place.
async function runSearch(text: string, plain: boolean, here: string | undefined, box: HTMLInputElement | null) {
  const q = text.trim();
  if (!q) return;
  addRecent(q);
  const ref = plain ? undefined : hereOf(location.pathname);
  // A question this building's own page answers in full ("internet?", "who owns it") opens
  // that section here, with no trip through the workspace and back.
  // Loaded on the first search, so the pages that share this bar don't carry it up front.
  const sec = ref?.startsWith("bbl:") ? (await import("../../lib/lotSection")).sectionHere(q) : undefined;
  if (sec && document.getElementById(sec)) {
    box?.blur();
    if (location.hash === `#${sec}`) dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = sec;
    return;
  }
  // In place when the router can (lib/instantLinks): the workspace's "Searching…" covers the
  // swap, with no document reload in between.
  openPage(handoffHref(q, ref && here ? { ref, label: here } : undefined));
}

/**
 * The bar every dossier page has: the mark home and the search box across the page (as on the
 * map, with the same lists as you type), then a line with the trail back up to the city. A question typed here is answered in the workspace about this page's place (lib/handoff):
 * "are there bedbugs at this address?" on a building page means this building. ⌘K focuses it.
 */
/** `about`: the name of the place this page is about (a building, a ZIP), for questions about it. */
export function TopBar({ trail, about: here }: { trail: Crumb[]; about?: string }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.current?.focus(); input.current?.select(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // The steps back up (borough, neighborhood, tract), on a line under the bar: the bar itself is the
  // logo and the search box across the page, as on the map. A phone shows the nearest two.
  const up = trail.slice(0, -1).filter((c) => c.href && c.href !== "/");
  // The longest hint the box has room for: a phone gets "Ask about {place}" or "Search the city".
  const hint = useFitPlaceholder(input, here ? [m.page_search_here({ place: here }), m.page_search_short_here({ place: here }), m.page_search()] : [m.page_search()]);
  // Focused and empty, the box lists this device's searches and examples, as the map's box does: on a
  // phone a tap on the box here used to open the keyboard over nothing.
  const recent = useRecent();
  const [focused, setFocused] = useState(false);
  const [empty, setEmpty] = useState(true);
  const [typed, setTyped] = useState("");
  const [closed, setClosed] = useState(false);
  const [ex, setEx] = useState(-1);
  const [forgot, setForgot] = useState<string[]>([]);
  const building = typeof location !== "undefined" && !!hereOf(location.pathname)?.startsWith("bbl:");
  // Free help is published wherever this bar is; the examples need only that flag.
  const rows = useMemo(() => exampleRows(recent, { help: true }, here ? { name: here, building } : undefined, forgot), [recent, here, building, forgot]);
  const showEx = focused && empty && !closed && rows.length > 0 && !!input.current;
  const exAt = ex < 0 ? -1 : Math.min(ex, rows.length - 1);
  const forget = (q: string) => { removeRecent(q); setForgot((f) => [...f, q]); };
  const run = (text: string, plain = false) => runSearch(text, plain, here, input.current);
  // A recent search runs again; an example only fills the box (examples never send).
  const pickRow = (row: ExampleRow) => {
    const el = input.current;
    if (!el) return;
    el.value = row.q;
    setEmpty(false);
    setEx(-1);
    if (row.kind === "recent") return void run(row.q);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(row.q.length, row.q.length));
  };
  return (
    <>
      <header {...stylex.props(s.top)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
        <div {...stylex.props(s.well)}>
        <form role="search" action={localHref("/")} {...stylex.props(s.form)} onSubmit={(e) => {
          e.preventDefault();
          void run(input.current?.value ?? "");
        }}>
          <span aria-hidden="true" {...stylex.props(s.kbd)}>⌘K</span>
          <input ref={input} type="search" name="q" autoComplete="off" spellCheck={false} aria-label={here ? m.page_search_label_here({ place: here }) : m.page_search()}
            aria-controls={showEx ? EXAMPLES_ID : undefined}
            aria-activedescendant={showEx && exAt >= 0 ? `${EXAMPLES_ID}-${exAt}` : undefined}
            onFocus={() => { setFocused(true); setClosed(false); }} onBlur={() => { setFocused(false); setEx(-1); }}
            onInput={(e) => { setEmpty(!e.currentTarget.value.trim()); setTyped(e.currentTarget.value); setEx(-1); }}
            onKeyDown={(e) => {
              if (closed && empty && e.key === "ArrowDown") { e.preventDefault(); setClosed(false); return setEx(-1); }
              if (!showEx || e.metaKey || e.ctrlKey) return;
              if (e.key === "ArrowDown") { e.preventDefault(); return setEx((i) => (i + 1) % rows.length); }
              if (e.key === "ArrowUp") { e.preventDefault(); return setEx((i) => (i < 0 ? rows.length - 1 : (i - 1 + rows.length) % rows.length)); }
              if (e.key === "Enter" && rows[exAt]) { e.preventDefault(); return pickRow(rows[exAt]); }
              if ((e.key === "Delete" || e.key === "Backspace") && rows[exAt]?.kind === "recent") { e.preventDefault(); return forget(rows[exAt].q); }
              if (e.key === "Escape") { e.preventDefault(); setClosed(true); }
            }}
            placeholder={hint} {...stylex.props(s.input)} />
        </form>
        </div>
        <Typed on={focused} q={typed} input={input.current} run={run} />
        {showEx ? <Suspense fallback={null}><Examples rows={rows} anchor={input.current!} active={exAt} onPick={pickRow} onHover={setEx}
          onRemove={forget} onClear={() => { setForgot((f) => [...f, ...recent]); clearRecent(); setEx(-1); }} pages={[]} onShown={noop} /></Suspense> : null}
        {/* Phones leave it out: there the search box needs the room (layout.e2e). */}
        <DonateLink sx={s.wideOnly} />
        <SuggestLink sx={s.wideOnly} />
        <ThemeSwitch />
        <a href={localHref("/places")} {...stylex.props(s.search)}>{m.page_all_places()}</a>
      </header>
        {/* The steps back up, on a line of their own under the bar (always there, so the stage's grid
            keeps its rows). Steps that lead nowhere new (the city, "Businesses") are left out; the
            page's heading says them, and its own name is the search box's placeholder. */}
        <nav aria-label={m.page_trail_label()} {...stylex.props(s.upRow, !up.length && s.upNone)}>
          {up.map((c, i) => (
            <span key={`${c.label}-${i}`} {...stylex.props(s.crumb, s.upCrumb, i < up.length - 2 && s.upFar, i === up.length - 1 && up.length > 1 && s.upLast)}>
              {i > 0 ? <span aria-hidden="true" {...stylex.props(s.sep)}>/</span> : null}
              <a href={localHref(c.href!)} {...stylex.props(s.crumbA, s.upA)}>{c.label}</a>
            </span>
          ))}
        </nav>
    </>
  );
}

const noop = () => {};

/** While the box has words in it and focus: the places, businesses and addresses they match. */
function Typed({ on, q, input, run }: { on: boolean; q: string; input: HTMLInputElement | null; run: (text: string, plain: boolean) => Promise<void> }) {
  if (!on || !q.trim() || !input) return null;
  const go = (text: string) => {
    input.value = text;
    void run(text, true);
  };
  const open = (href: string) => {
    input.blur();
    openPage(href);
  };
  return <Suspense fallback={null}><PageSuggest q={q} input={input} onGo={go} onHref={open} /></Suspense>;
}

/** A section: a small header line (title left, period or scope right), the body, then the caption. */
export function Section({ title, aside, caption, children, id }: { title: string; aside?: ReactNode; caption?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section {...stylex.props(s.blk)} aria-labelledby={id}>
      <h2 id={id} {...stylex.props(s.h2)}><span {...stylex.props(s.h2L)}>{mark311(title)}</span>{aside ? <span>{mark311(aside)}</span> : null}</h2>
      {mark311(children)}
      {caption ? <p {...stylex.props(s.cap)}>{mark311(caption)}</p> : null}
    </section>
  );
}

/** Key-value rows with right-aligned values. */
export function Facts({ rows, single }: { rows: [ReactNode, ReactNode][]; single?: boolean }) {
  return (
    <dl {...stylex.props(s.dl, single && s.dl1)}>
      {rows.map(([k, v], i) => (
        <div key={i} {...stylex.props(s.kv)}>
          <dt {...stylex.props(s.k)}>{k}</dt>
          <dd {...stylex.props(s.v)}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A list of linked rows: label, a dimmed detail, a right-aligned number. */
/** `onMark`: told the row's `mark` while it is pointed at or focused, and null after, so a map can light that lot. */
export function LinkList({ rows, onMark }: { rows: { href: string; label: ReactNode; sub?: ReactNode; value?: ReactNode; mark?: string }[]; onMark?: (k: string | null) => void }) {
  return (
    <GlideGroup as="ol" sx={[s.list, part.rows]}>
      {rows.map((r, i) => (
        <li key={r.href + i}>
          <a href={localHref(r.href)} {...stylex.props(part.row, s.row)}
            {...(onMark && r.mark ? { onPointerEnter: () => onMark(r.mark!), onPointerLeave: () => onMark(null), onFocus: () => onMark(r.mark!), onBlur: () => onMark(null) } : {})}>
            <span {...stylex.props(s.rowL)}>{mark311(r.label)}{r.sub ? <span {...stylex.props(s.sub)}> · {r.sub}</span> : null}</span>
            {r.value != null ? <span {...stylex.props(s.rowV)}>{r.value}</span> : null}
          </a>
        </li>
      ))}
    </GlideGroup>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p {...stylex.props(s.empty)}>{children}</p>;
}

export function Missing({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div data-scroll="page" {...stylex.props(s.page)}>
      {/* The search box stays: a page that isn't there is where people search next. */}
      <TopBar trail={[]} />
      <div {...stylex.props(s.nf)} role="status">
        <p {...stylex.props(s.nfH)}>{title}</p>
        <p {...stylex.props(s.nfP)}>{body}</p>
        <a href={localHref("/")} {...stylex.props(s.crumbA)}>{m.page_back_city()}</a>
      </div>
    </div>
  );
}

export const pageStyles = stylex.create({
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  dim: { color: color.fg3 },
  a: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  action: { display: "inline-flex", alignItems: "center", minHeight: layout.hit, color: color.fg, textDecoration: "none", fontSize: t.md,
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": color.fg2 } },  outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  tag: { fontSize: t.sm, color: color.fg3 },
});

const s = stylex.create({
  wideOnly: { display: { default: "inline-flex", [media.phone]: "none" } },
  // The document scrolls (data-scroll="page", app.css), so Back on a phone returns to where you were.
  // No clip here: the document clips sideways, and a clipping box around the sticky bar shook it on iPhone.
  page: { minHeight: "100%", backgroundColor: color.window, color: color.fg },
  // On the window, like the app's own bar: no rule under it, the search box is the one edge.
  // The logo, the search box across the rest of the bar, then the theme switch and All places, all on
  // one center line, the box as far from the bar's top as from its bottom (as on the map).
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: { default: space.s4, [media.phone]: space.s3 }, paddingInline: layout.logoInset,
    position: "sticky", top: 0, zIndex: 2, backgroundColor: color.window },
  upRow: { display: "flex", alignItems: "center", minWidth: 0, overflow: "hidden", whiteSpace: "nowrap",
    fontSize: t.sm, height: { default: layout.rowCompact, [media.noHover]: layout.touch }, paddingInline: layout.logoInset, backgroundColor: color.window },
  // No steps up (the city's own page): the line takes no room, but stays in the stage's grid.
  upNone: { height: 0 },
  // A phone shows the nearest two steps.
  upFar: { display: { default: "inline-flex", [media.phone]: "none" } },
  // Each step is as tall as its line, so the whole line height takes a tap (the line clips the rest).
  upCrumb: { flexShrink: 1, alignSelf: "stretch" },
  // The nearer step ("Tract 44") keeps its width while it is short; the longer neighborhood name gives way.
  upLast: { flexShrink: 0, maxWidth: "50%" },
  // A block as tall as the line, not a flex box: text-overflow only draws its ellipsis on a block's
  // own text, so a flex link cut "Sector censal 44" off mid-letter.
  upA: { display: "block", alignSelf: "stretch", paddingBlock: 0, lineHeight: { default: layout.rowCompact, [media.noHover]: layout.touch } },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none", flexShrink: 0 },
  crumb: { display: "inline-flex", alignItems: "center", minWidth: 0 },
  sep: { color: color.rule2, paddingInline: "8px" },
  // Its ellipsis needs overflow: hidden, which would clip the touch hit area (app.css), so on a touch
  // screen padding makes the link itself a thumb tall.
  crumbA: { color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } }, textDecoration: "none",  minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
    paddingBlock: { default: 0, [media.noHover]: `calc((${layout.touch} - 1lh) / 2)` } },
  // On a phone: a thumb-sized box with 16 px text, so tapping it doesn't zoom the page (iOS), and no ⌘K.
  // On the narrowest phones (320) the box gives way rather than push the bar wider than the screen.
  // The map's search box: a well across the bar, a 32 px line with 4 px around it (a thumb tall on a phone).
  // On the narrowest phones (320) it gives way rather than push the bar wider than the screen.
  well: { flex: "1 1 0", minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center",
    height: { default: `calc(${space.s8} + 2 * ${space.s1})`, [media.phone]: layout.touch }, paddingInline: space.s3,
    backgroundColor: color.well, borderRadius: shape.radiusMd,
    boxShadow: { default: `inset 0 0 0 1px ${color.edge}`, ":focus-within": `inset 0 0 0 ${shape.focus} ${color.ice}` } },
  form: { display: "flex", alignItems: "center", gap: "10px", minWidth: 0, height: "100%" },
  kbd: { fontSize: t.xs, fontWeight: t.w500, color: color.fg3, flexShrink: 0, display: { default: "inline", [media.noHover]: "none" } },
  input: { flex: 1, minWidth: 0, alignSelf: "stretch", borderWidth: 0, backgroundColor: "transparent", outline: "none", color: color.fg, padding: 0, fontSize: { default: t.md, [media.phone]: t.touchInput },
    "::placeholder": { color: color.fg3 } },
  search: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "none", fontSize: t.sm, flexShrink: 0, paddingInline: "12px", paddingBlock: 0, minHeight: "32px", alignItems: "center", borderRadius: shape.round, cornerShape: "round",
    backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } }, boxShadow: `inset 0 0 0 1px ${color.edge}`, 
    display: { default: "inline-flex", [media.phone]: "none" } },
  // The theme switch: the same pill as All places, round, the sun or moon alone, on phones too.
  main: { maxWidth: "1180px", marginInline: "auto", paddingInline: { default: "32px", [media.phone]: "16px" }, paddingBottom: "80px" },
  ident: { gridArea: "ident", paddingTop: { default: "36px", [media.phone]: "20px" }, paddingBottom: "24px", maxWidth: "80ch" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", gap: "16px" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums", letterSpacing: "0.04em", alignSelf: "center" },
  h1: { marginTop: "8px", marginBottom: "4px", fontSize: { default: "2rem", [media.phone]: t.xl }, lineHeight: t.lhTight, fontWeight: t.w600,
    letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2, fontSize: t.lg },
  lede: { marginTop: "16px", marginBottom: 0, fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, maxWidth: "68ch", textWrap: "pretty" },
  actions: { display: "flex", gap: "24px", marginTop: "16px", flexWrap: "wrap" },
  // The side column sits beside the identity block, not under it: under it, the block's right side
  // was left empty (the block stops at 80ch). Its top padding plus a section's own puts its first
  // heading level with the kind line. The second row takes any extra height of a side column longer
  // than the block, so the main column starts right under the block. Phones stack the three.
  cols: { display: "grid", gridTemplateColumns: { default: "minmax(0,1fr) 320px", [media.narrow]: "minmax(0,1fr) 280px", [media.phone]: "1fr" },
    gridTemplateRows: { default: "auto 1fr", [media.phone]: "auto" },
    gridTemplateAreas: { default: '"ident side" "main side"', [media.phone]: '"ident" "main" "side"' },
    columnGap: "48px", alignItems: "start" },
  mainCol: { gridArea: "main", minWidth: 0 },
  side: { gridArea: "side", minWidth: 0, paddingTop: { default: "14px", [media.phone]: 0 } },
  blk: { paddingTop: "22px", paddingBottom: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h2: { marginTop: 0, marginBottom: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px",
    fontVariantNumeric: "tabular-nums",
    // A link to a section (#stabilized) lands with its heading clear of the sticky top bar (QA-281).
    scrollMarginTop: `calc(${layout.cmd} + ${space.s5})` },
  h2L: { color: color.fg, fontWeight: t.w500 },
  cap: { marginTop: "12px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh, maxWidth: "78ch" },
  dl: { margin: 0, display: "grid", gridTemplateColumns: { default: "1fr 1fr", [media.phone]: "1fr" }, columnGap: "32px" },
  dl1: { gridTemplateColumns: "1fr" },
  kv: { display: "flex", justifyContent: "space-between", gap: "16px", paddingBlock: "7px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  k: { color: color.fg3, flexShrink: 0 },
  v: { margin: 0, textAlign: "right", fontVariantNumeric: "tabular-nums", color: color.fg, minWidth: 0, overflowWrap: "anywhere" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: { justifyContent: "space-between", gap: "12px", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } } },
  rowL: { minWidth: 0, overflowWrap: "anywhere" },
  sub: { color: color.fg3, fontSize: t.sm },
  rowV: { fontVariantNumeric: "tabular-nums", color: color.fg, flexShrink: 0 },
  empty: { margin: 0, color: color.fg3 },
  // The rest of the screen under the bar, the words centered in it.
  nf: { display: "grid", placeContent: "center", gap: "8px", minHeight: `calc(100dvh - ${layout.cmd})`, paddingInline: "16px", maxWidth: "60ch", marginInline: "auto" },
  nfH: { margin: 0, fontSize: t.xl, fontWeight: t.w600, color: color.fg },
  nfP: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
});
