// Shared dossier page template, top bar with search, rich-text slot helper, and common primitives.
import * as stylex from "@stylexjs/stylex";
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GlideGroup, part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { openPage } from "../../lib/instantLinks";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { SuggestLink } from "../shell/SuggestLink";
import { DonateLink } from "../money/DonateLink";
import { Logo } from "../brand/Logo";
import { EXAMPLES_ID, exampleRows, type ExampleRow } from "../../lib/examples";
import { addRecent, clearRecent, removeRecent, useRecent } from "../../lib/recent";
import { handoffHref, hereOf } from "../../lib/handoff";
import { mark311 } from "../../lib/pill311";
import { localHref } from "../../lib/i18n";
import { useFitPlaceholder } from "../../lib/fitPlaceholder";
import { m } from "../../paraglide/messages.js";

const Examples = lazy(() => import("../search/Examples").then((x) => ({ default: x.Examples })));
const PageSuggest = lazy(() => import("../search/PageSuggest").then((x) => ({ default: x.PageSuggest })));

const SLOT = /\ue000(\d+)\ue001/;
export const slot = (i: number) => `\ue000${i}\ue001`;
export function rich(text: string, ...nodes: ReactNode[]): ReactNode {
  const parts = text.split(SLOT);
  return parts.length === 1 ? text : parts.map((p, i) => (i % 2 ? <Fragment key={i}>{nodes[Number(p)]}</Fragment> : p));
}

export interface Crumb { href?: string; label: string }

export function DossierPage({ trail, kind, id, title, where, lede, actions, main, side }: {
  trail: Crumb[]; kind: string; id?: string; title: string; where?: ReactNode; lede: ReactNode; actions?: ReactNode; main: ReactNode; side: ReactNode;
}) {
  return (
    <div {...stylex.props(s.page)}>
      <TopBar trail={trail} />
      <main {...stylex.props(part.doc, s.main)}>
        <section {...stylex.props(s.ident)}>
          <div {...stylex.props(s.ty)}><span>{kind}</span>{id ? <span {...stylex.props(s.id)}>{id}</span> : null}</div>
          <h1 {...stylex.props(s.h1)}>{title}</h1>
          {where ? <div {...stylex.props(s.where)}>{where}</div> : null}
          <p {...stylex.props(s.lede)}>{lede}</p>
          {actions ? <div {...stylex.props(s.actions)}>{actions}</div> : null}
        </section>
        <div {...stylex.props(s.cols)}>
          <div {...stylex.props(s.mainCol)}>{main}</div>
          <aside {...stylex.props(s.side)}>{side}</aside>
        </div>
      </main>
    </div>
  );
}

async function runSearch(text: string, plain: boolean, here: string | undefined, box: HTMLInputElement | null) {
  const q = text.trim();
  if (!q) return;
  addRecent(q);
  const ref = plain ? undefined : hereOf(location.pathname);
  const sec = ref?.startsWith("bbl:") ? (await import("../../lib/lotSection")).sectionHere(q) : undefined;
  if (sec && document.getElementById(sec)) {
    box?.blur();
    if (location.hash === `#${sec}`) dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = sec;
    return;
  }
  openPage(handoffHref(q, ref && here ? { ref, label: here } : undefined));
}

const noop = () => {};

export function TopBar({ trail, about: here }: { trail: Crumb[]; about?: string }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.current?.focus(); input.current?.select(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const up = trail.slice(0, -1).filter((c) => c.href && c.href !== "/");
  const hint = useFitPlaceholder(input, here ? [m.page_search_here({ place: here }), m.page_search_short_here({ place: here }), m.page_search()] : [m.page_search()]);
  const recent = useRecent();
  const [focused, setFocused] = useState(false), [empty, setEmpty] = useState(true), [typed, setTyped] = useState("");
  const [closed, setClosed] = useState(false), [ex, setEx] = useState(-1), [forgot, setForgot] = useState<string[]>([]);
  const building = typeof location !== "undefined" && !!hereOf(location.pathname)?.startsWith("bbl:");
  const rows = useMemo(() => exampleRows(recent, { help: true }, here ? { name: here, building } : undefined, forgot), [recent, here, building, forgot]);
  const showEx = focused && empty && !closed && rows.length > 0 && !!input.current;
  const exAt = ex < 0 ? -1 : Math.min(ex, rows.length - 1);
  const forget = (q: string) => { removeRecent(q); setForgot((f) => [...f, q]); };
  const run = (text: string, plain = false) => runSearch(text, plain, here, input.current);
  const pickRow = (row: ExampleRow) => {
    const el = input.current;
    if (!el) return;
    el.value = row.q; setEmpty(false); setEx(-1);
    if (row.kind === "recent") return void run(row.q);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(row.q.length, row.q.length));
  };
  return (
    <>
      <header {...stylex.props(s.top)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}><Logo /></a>
        <div {...stylex.props(s.well)}>
          <form role="search" action={localHref("/")} {...stylex.props(s.form)} onSubmit={(e) => { e.preventDefault(); void run(input.current?.value ?? ""); }}>
            <span aria-hidden="true" {...stylex.props(s.kbd)}>⌘K</span>
            <input ref={input} type="search" name="q" autoComplete="off" spellCheck={false}
              aria-label={here ? m.page_search_label_here({ place: here }) : m.page_search()}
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
        {focused && typed.trim() && input.current ? (
          <Suspense fallback={null}>
            <PageSuggest q={typed} input={input.current} onGo={(text) => { input.current!.value = text; void run(text, true); }}
              onHref={(href) => { input.current!.blur(); openPage(href); }} />
          </Suspense>
        ) : null}
        {showEx ? (
          <Suspense fallback={null}>
            <Examples rows={rows} anchor={input.current!} active={exAt} onPick={pickRow} onHover={setEx}
              onRemove={forget} onClear={() => { setForgot((f) => [...f, ...recent]); clearRecent(); setEx(-1); }} pages={[]} onShown={noop} />
          </Suspense>
        ) : null}
        <DonateLink sx={s.wideOnly} />
        <SuggestLink sx={s.wideOnly} />
        <ThemeSwitch />
        <a href={localHref("/places")} {...stylex.props(s.search)}>{m.page_all_places()}</a>
      </header>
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

export function Section({ title, aside, caption, children, id }: { title: string; aside?: ReactNode; caption?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section {...stylex.props(s.blk)} aria-labelledby={id}>
      <h2 id={id} {...stylex.props(s.h2)}><span {...stylex.props(s.h2L)}>{mark311(title)}</span>{aside ? <span>{mark311(aside)}</span> : null}</h2>
      {mark311(children)}
      {caption ? <p {...stylex.props(s.cap)}>{mark311(caption)}</p> : null}
    </section>
  );
}

export function Facts({ rows, single }: { rows: [ReactNode, ReactNode][]; single?: boolean }) {
  return (
    <dl {...stylex.props(s.dl, single && s.dl1)}>
      {rows.map(([k, v], i) => (
        <div key={i} {...stylex.props(s.kv)}><dt {...stylex.props(s.k)}>{k}</dt><dd {...stylex.props(s.v)}>{v}</dd></div>
      ))}
    </dl>
  );
}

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

export const Empty = ({ children }: { children: ReactNode }) => <p {...stylex.props(s.empty)}>{children}</p>;

export function Missing({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div {...stylex.props(s.page)}>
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
  a: { color: color.fg2, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg } },
  action: { display: "inline-flex", alignItems: "center", minHeight: layout.hit, color: color.fg, textDecoration: "none", fontSize: t.md, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2, ":hover": { borderBottomColor: color.fg2 }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  tag: { fontSize: t.sm, color: color.fg3 },
});

const s = stylex.create({
  wideOnly: { display: { default: "inline-flex", [media.phone]: "none" } },
  page: { height: "100%", overflow: "auto", backgroundColor: color.window, color: color.fg },
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: { default: space.s4, [media.phone]: space.s3 }, paddingInline: layout.logoInset, position: "sticky", top: 0, zIndex: 2, backgroundColor: color.window },
  upRow: { display: "flex", alignItems: "center", minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", fontSize: t.sm, height: { default: layout.rowCompact, [media.noHover]: layout.touch }, paddingInline: layout.logoInset, backgroundColor: color.window },
  upNone: { height: 0 },
  upFar: { display: { default: "inline-flex", [media.phone]: "none" } },
  upCrumb: { flexShrink: 1, alignSelf: "stretch" },
  upLast: { flexShrink: 0, maxWidth: "50%" },
  upA: { display: "block", alignSelf: "stretch", paddingBlock: 0, lineHeight: { default: layout.rowCompact, [media.noHover]: layout.touch } },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none", flexShrink: 0 },
  crumb: { display: "inline-flex", alignItems: "center", minWidth: 0 },
  sep: { color: color.rule2, paddingInline: "8px" },
  crumbA: { color: color.fg3, textDecoration: "none", ":hover": { color: color.fg }, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingBlock: { default: 0, [media.noHover]: `calc((${layout.touch} - 1lh) / 2)` } },
  well: { flex: "1 1 0", minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", height: { default: `calc(${space.s8} + 2 * ${space.s1})`, [media.phone]: layout.touch }, paddingInline: space.s3, backgroundColor: color.well, borderRadius: shape.radiusMd, boxShadow: { default: `inset 0 0 0 1px ${color.edge}`, ":focus-within": `inset 0 0 0 1px ${color.edge2}` } },
  form: { display: "flex", alignItems: "center", gap: "10px", minWidth: 0, height: "100%" },
  kbd: { fontSize: t.xs, fontWeight: t.w500, color: color.fg3, flexShrink: 0, display: { default: "inline", [media.noHover]: "none" } },
  input: { flex: 1, minWidth: 0, alignSelf: "stretch", borderWidth: 0, backgroundColor: "transparent", outline: "none", color: color.fg, padding: 0, fontSize: { default: t.md, [media.phone]: t.touchInput }, "::placeholder": { color: color.fg3 } },
  search: { color: color.fg2, textDecoration: "none", fontSize: t.sm, flexShrink: 0, paddingInline: "12px", paddingBlock: 0, minHeight: "32px", alignItems: "center", borderRadius: shape.round, cornerShape: "round", backgroundColor: { default: color.raise, ":hover": color.select }, boxShadow: `inset 0 0 0 1px ${color.edge}`, ":hover": { color: color.fg }, display: { default: "inline-flex", [media.phone]: "none" } },
  main: { maxWidth: "1180px", marginInline: "auto", paddingInline: { default: "32px", [media.phone]: "16px" }, paddingBottom: "80px" },
  ident: { paddingTop: { default: "36px", [media.phone]: "20px" }, paddingBottom: "24px", maxWidth: "80ch" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", gap: "16px" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums", letterSpacing: "0.04em", alignSelf: "center" },
  h1: { marginTop: "8px", marginBottom: "4px", fontSize: { default: "2rem", [media.phone]: t.xl }, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2, fontSize: t.lg },
  lede: { marginTop: "16px", marginBottom: 0, fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, maxWidth: "68ch", textWrap: "pretty" },
  actions: { display: "flex", gap: "24px", marginTop: "16px", flexWrap: "wrap" },
  cols: { display: "grid", gridTemplateColumns: { default: "minmax(0,1fr) 320px", [media.narrow]: "minmax(0,1fr) 280px", [media.phone]: "1fr" }, columnGap: "48px" },
  mainCol: { minWidth: 0 },
  side: { minWidth: 0 },
  blk: { paddingTop: "22px", paddingBottom: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  h2: { marginTop: 0, marginBottom: "12px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between", gap: "12px", fontVariantNumeric: "tabular-nums", scrollMarginTop: `calc(${layout.cmd} + ${space.s5})` },
  h2L: { color: color.fg, fontWeight: t.w500 },
  cap: { marginTop: "12px", marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh, maxWidth: "78ch" },
  dl: { margin: 0, display: "grid", gridTemplateColumns: { default: "1fr 1fr", [media.phone]: "1fr" }, columnGap: "32px" },
  dl1: { gridTemplateColumns: "1fr" },
  kv: { display: "flex", justifyContent: "space-between", gap: "16px", paddingBlock: "7px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  k: { color: color.fg3, flexShrink: 0 },
  v: { margin: 0, textAlign: "right", fontVariantNumeric: "tabular-nums", color: color.fg, minWidth: 0, overflowWrap: "anywhere" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: { justifyContent: "space-between", gap: "12px", ":hover": { color: color.fg } },
  rowL: { minWidth: 0, overflowWrap: "anywhere" },
  sub: { color: color.fg3, fontSize: t.sm },
  rowV: { fontVariantNumeric: "tabular-nums", color: color.fg, flexShrink: 0 },
  empty: { margin: 0, color: color.fg3 },
  nf: { display: "grid", placeContent: "center", gap: "8px", minHeight: "100%", paddingInline: "16px", maxWidth: "60ch", marginInline: "auto" },
  nfH: { margin: 0, fontSize: t.xl, fontWeight: t.w600, color: color.fg },
  nfP: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
});
