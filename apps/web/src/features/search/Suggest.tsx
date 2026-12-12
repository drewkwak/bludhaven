// Shared search dropdown primitives: floating pane positioning/styles, row kind icons, clickable
// note suggestions, "read as" kind tag/row, debounced address hits, keyboard list navigation, and
// the shared address suggestion list used by both CommandLine and PageSuggest.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { RUN_EVENT } from "../brief/Brief";
import { tryParts } from "../../lib/noteTries";
import { useReading, useSearchAs } from "../../lib/searchAs";
import { addressChoice } from "../../lib/addressWords";
import { listingAddress } from "../../lib/listing";
import type { Places } from "../../lib/data";
import type { AddressHit, SearchAs } from "./route";
import { m } from "../../paraglide/messages.js";

export const INSET = `calc(${space.s2} + ${space.s0})`;
export const NUDGE = `calc(${space.s1} + ${space.s0})`;
export const DROP_WELL = "data-drop-well";
const PANE = "data-read-as";
const READ_ROW_ID = "bh-read-as";

export function dropAt(input: HTMLElement, min: string = layout.dossier): CSSProperties {
  const well = input.closest("form")?.parentElement?.closest("header")
    ? input.closest("form")!.parentElement!
    : (input.closest(`[${DROP_WELL}]`) ?? input);
  const r = well.getBoundingClientRect();
  const own = input.getBoundingClientRect();
  return {
    "--drop-left": `${r.left}px`,
    "--drop-top": `${r.bottom}px`,
    "--drop-top-phone": `${own.bottom}px`,
    "--drop-width": `${r.width}px`,
    "--drop-min": min,
  } as CSSProperties;
}

const WIDTH = `min(calc(100vw - 2 * ${space.s2}), max(var(--drop-min), var(--drop-width)))`;
const enter = stylex.keyframes({ from: { transform: `translateY(calc(-1 * ${space.s1}))` }, to: { transform: "none" } });

export const drop = stylex.create({
  box: {
    position: "fixed", zIndex: 50, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: space.s1,
    left: { default: `max(${space.s2}, min(var(--drop-left), calc(100vw - ${space.s2} - ${WIDTH})))`, [media.phone]: space.s2 },
    top: { default: `calc(var(--drop-top) + ${NUDGE})`, [media.phone]: "var(--drop-top-phone)" },
    width: { default: WIDTH, [media.phone]: `calc(100vw - 2 * ${space.s2})` },
    maxHeight: { default: `calc(100dvh - var(--drop-top) - ${NUDGE} - ${space.s2})`, [media.phone]: `calc(100dvh - var(--drop-top-phone) - ${space.s2})` },
    margin: 0, padding: NUDGE, overflowY: "auto", overscrollBehavior: "contain", listStyle: "none",
    backgroundColor: { default: `color-mix(in srgb, ${color.panel} 94%, transparent)`, [media.phone]: color.panel },
    backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur,
    borderRadius: shape.radiusMd, borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.glassRule,
    boxShadow: depth.float, animationName: enter, animationDuration: motion.tooltip, animationTimingFunction: motion.easeOut,
  },
  cap: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.s3, margin: 0, minHeight: layout.rowCompact, paddingInline: INSET, fontSize: t.xs, fontWeight: t.w500, color: color.fg3 },
  capIcon: { paddingInlineStart: `calc(2 * ${INSET} + ${space.s4})` },
  row: { display: "flex", alignItems: "center", gap: INSET, minHeight: { default: `calc(${layout.row} + ${space.s1})`, [media.noHover]: layout.touch }, paddingBlock: NUDGE, paddingInline: INSET, borderRadius: shape.radius, fontSize: t.md, color: color.fg2, cursor: "pointer" },
  on: { backgroundColor: color.select, color: color.fg },
  keys: { display: { default: "inline", [media.noHover]: "none" }, fontWeight: t.w400, whiteSpace: "nowrap" },
});

export type IconKind = "recent" | "address" | "sun" | "place" | "map" | "help" | "compare" | "shop" | "landlord" | "auto" | "ask";

const ICON_PATH: Partial<Record<IconKind, string>> = {
  address: "M3.5 13.5v-9l5-2v11M8.5 6.5l4 1.5v5.5M2 13.5h12M5.5 6.5v.01M5.5 9v.01M5.5 11.5v.01",
  map: "M2 4l4-1.5 4 1.5 4-1.5v9.5l-4 1.5-4-1.5-4 1.5zM6 2.5v9.5M10 4v9.5",
  shop: "M2.5 6.5l1-4h9l1 4M2.5 6.5h11M3.5 6.5v7h9v-7M6.5 13.5v-4h3v4",
  help: "M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z",
  compare: "M2.5 13.5v-6h4v6M9.5 13.5v-11h4v11M1.5 13.5h13",
  ask: "M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z",
};

export function KindIcon({ kind }: { kind: IconKind }) {
  const d = ICON_PATH[kind];
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.icon)}>
      {d ? <path d={d} />
        : kind === "auto" ? <circle cx="8" cy="8" r="1.75" />
        : kind === "landlord" ? <><circle cx="5.5" cy="8" r="2.75" /><path d="M8.25 8h6M12 8v2.25M14.25 8v1.75" /></>
        : kind === "recent" ? <><circle cx="8" cy="8" r="6" /><path d="M8 4.75V8l2.25 1.5" /></>
        : kind === "sun" ? <><circle cx="8" cy="8" r="2.75" /><path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5" /><path d="M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1" /></>
        : <><path d="M8 14s-4.5-4.1-4.5-7.5a4.5 4.5 0 0 1 9 0C12.5 9.9 8 14 8 14z" /><circle cx="8" cy="6.5" r="1.5" /></>}
    </svg>
  );
}

/** A search note with its `Try "…"` suggestions as clickable buttons. */
export function NoteText({ note }: { note: string }) {
  return (
    <>
      {tryParts(note).map((p, i) =>
        typeof p === "string" ? p : (
          <button key={i} type="button" {...stylex.props(s.try)} onClick={() => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: p.q }))}>
            “{p.q}”
          </button>
        ),
      )}
    </>
  );
}

type Kind = { as: SearchAs; icon: IconKind; name: () => string; sub: () => string };
const AUTO: Kind = { as: "auto", icon: "auto", name: m.search_as_auto, sub: m.search_as_auto_sub };
export const KINDS: Kind[] = [
  AUTO,
  { as: "address", icon: "address", name: m.search_as_address, sub: m.search_as_address_sub },
  { as: "place", icon: "place", name: m.search_as_place, sub: m.search_as_place_sub },
  { as: "landlord", icon: "landlord", name: m.search_as_landlord, sub: m.search_as_landlord_sub },
  { as: "business", icon: "shop", name: m.search_as_business, sub: m.search_as_business_sub },
  { as: "question", icon: "ask", name: m.search_as_question, sub: m.search_as_question_sub },
];
const kindOf = (as: SearchAs) => KINDS.find((k) => k.as === as) ?? AUTO;
export const kindName = (as: SearchAs) => kindOf(as).name();

export function ReadTag({ text, input }: { text: string; input: HTMLInputElement | null }) {
  const [as, setAs] = useSearchAs();
  const reading = useReading();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const picked = as !== "auto";
  const shown: SearchAs | null = picked ? as : text.trim() ? (reading ?? "auto") : null;
  useEffect(() => { if (!shown) setOpen(false); }, [shown]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const n = e.target instanceof Node ? e.target : null;
      if (n && (btn.current?.contains(n) || (n instanceof Element && n.closest(`[${PANE}]`)))) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc, true);
    return () => { removeEventListener("pointerdown", away, true); removeEventListener("keydown", esc, true); };
  }, [open]);
  if (!shown) return null;
  const k = kindOf(shown);
  return (
    <>
      <span {...stylex.props(s.tag, picked && s.tagPicked)}>
        <button ref={btn} type="button" aria-expanded={open} aria-label={m.search_as_label({ kind: k.name() })}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (document.getElementById(READ_ROW_ID) ? input?.focus() : setOpen((o) => !o))}
          {...stylex.props(s.tagBtn)}>
          <KindIcon kind={k.icon} />
          <span>{k.name()}</span>
        </button>
        {picked ? (
          <button type="button" aria-label={m.search_as_back()} onMouseDown={(e) => e.preventDefault()}
            onClick={() => { setAs("auto"); input?.focus(); }} {...stylex.props(s.clear)}>
            <svg aria-hidden="true" viewBox="0 0 10 10" {...stylex.props(s.x)}><path d="M2.5 2.5l5 5M7.5 2.5l-5 5" /></svg>
          </button>
        ) : null}
      </span>
      {open && input && !document.getElementById(READ_ROW_ID) ? createPortal(
        <div {...{ [PANE]: "" }} {...stylex.props(drop.box, s.pane)} style={dropAt(input, layout.rail)} onMouseDown={(e) => e.preventDefault()}>
          <ReadAsRow input={input} onPicked={() => setOpen(false)} />
        </div>,
        document.body,
      ) : null}
    </>
  );
}

export function ReadAsRow({ input, onPicked, kinds }: { input: HTMLInputElement | null; onPicked?: () => void; kinds?: SearchAs[] }) {
  const [as, setAs] = useSearchAs();
  const reading = useReading();
  const now: SearchAs = as !== "auto" ? as : (reading ?? "auto");
  const others = KINDS.filter((k) => k.as !== now && (k.as === "auto" ? as !== "auto" : !kinds || kinds.includes(k.as)));
  return (
    <div id={READ_ROW_ID} role="group" aria-label={m.search_as_or()} {...stylex.props(s.row)}>
      <span {...stylex.props(s.or)}>{m.search_as_or()}</span>
      {others.map((k) => (
        <button key={k.as} type="button" onMouseDown={(e) => e.preventDefault()}
          onClick={() => { setAs(k.as); onPicked?.(); input?.focus(); }} {...stylex.props(s.chip)}>
          <KindIcon kind={k.icon} />
          {k.name()}
        </button>
      ))}
    </div>
  );
}

/** Arrow keys, Enter and Escape on a combobox input, plus ARIA combobox attributes while open. */
export function useListKeys({
  input, listId, open, count, active, setActive, onEnter, onClose, wrapUpFromNeg,
}: {
  input: HTMLInputElement;
  listId: string;
  open: boolean;
  count: number;
  active: number;
  setActive: (f: (i: number) => number) => void;
  onEnter: () => boolean | void;
  onClose: () => void;
  wrapUpFromNeg?: boolean;
}) {
  const enterRef = useRef(onEnter);
  const closeRef = useRef(onClose);
  enterRef.current = onEnter;
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === "ArrowDown") { stop(); setActive((i) => (i + 1) % count); }
      else if (e.key === "ArrowUp") { stop(); setActive((i) => (wrapUpFromNeg && i <= 0 ? count - 1 : (i - 1 + count) % count)); }
      else if (e.key === "Escape") { stop(); closeRef.current(); }
      else if (e.key === "Enter" && enterRef.current() !== false) stop();
    };
    input.addEventListener("keydown", onKey);
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", listId);
    if (active >= 0) input.setAttribute("aria-activedescendant", `${listId}-${active}`);
    else input.removeAttribute("aria-activedescendant");
    return () => {
      input.removeEventListener("keydown", onKey);
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      if (input.getAttribute("aria-controls") === listId) input.removeAttribute("aria-controls");
    };
  }, [open, count, active, input, listId, setActive, wrapUpFromNeg]);
}

/** Debounced /api/v1/search address hits with optional fallback/post-process. */
export function useAddressHits(
  q: string,
  enabled: boolean,
  onDone?: (hits: AddressHit[], qTrim: string) => void,
  enhance?: (hits: AddressHit[], q: string) => Promise<AddressHit[]>,
): AddressHit[] {
  const [hits, setHits] = useState<AddressHit[]>([]);
  const doneRef = useRef(onDone);
  const enhRef = useRef(enhance);
  doneRef.current = onDone;
  enhRef.current = enhance;
  useEffect(() => {
    if (!enabled || q.trim().length < 4) return setHits([]);
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/search?v=3&q=${encodeURIComponent(listingAddress(q) ?? q)}`, { signal: ctl.signal })
        .then((r): Promise<{ data?: AddressHit[] }> | { data?: AddressHit[] } => (r.ok ? r.json() : { data: [] }))
        .then(async (j) => {
          const raw = j.data ?? [];
          const next = enhRef.current ? await enhRef.current(raw, q) : raw;
          return next.map((x) => ({ ...x, label: addressChoice(x.label) }));
        })
        .then((h) => {
          if (ctl.signal.aborted) return;
          setHits(h);
          doneRef.current?.(h, q.trim());
        })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [q, enabled]);
  return hits;
}

/** Shared address listbox portal used by CommandLine and PageSuggest. */
export function AddressList({
  id, optionPrefix, anchor, style, label, hits, active, areas, header, onPick, onHover, onCompare,
}: {
  id: string;
  optionPrefix: string;
  anchor: HTMLElement;
  style?: CSSProperties;
  label?: string;
  hits: AddressHit[];
  active: number;
  areas?: Places;
  header?: ReactNode;
  onPick: (h: AddressHit) => void;
  onHover: (i: number) => void;
  onCompare?: (h: AddressHit) => void;
}) {
  return createPortal(
    <div role="region" aria-label={m.app_addr_list()}>
      <ul id={id} role="listbox" aria-label={label ?? m.app_addr_list()} {...stylex.props(drop.box)} style={style ?? dropAt(anchor)} onMouseDown={(e) => e.preventDefault()}>
        {header}
        {hits.map((h, i) => (
          <li key={h.id} id={`${optionPrefix}-${i}`} role="option" aria-selected={i === active}
            {...stylex.props(drop.row, s.opt, i === active && drop.on)}
            onMouseDown={(e) => { e.preventDefault(); onPick(h); }} onMouseEnter={() => onHover(i)}>
            <KindIcon kind="address" />
            <span {...stylex.props(s.optText)}>
              <span {...stylex.props(s.optMain)}>{h.label}</span>
              <span {...stylex.props(s.optSub, !!onCompare && !!h.bin && s.optSubCmp)}>
                {h.nta && areas?.nta[h.nta] ? areas.nta[h.nta]![0] : ""}
              </span>
            </span>
            {onCompare && h.bin ? (
              <span aria-hidden="true" title={m.search_compare_label({ address: h.label })}
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onCompare(h); }} {...stylex.props(s.optCmp)}>
                {m.search_compare()}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
}

const s = stylex.create({
  icon: { flexShrink: 0, width: space.s4, height: space.s4, fill: "none", stroke: "currentColor", strokeWidth: 1.25, strokeLinecap: "round", strokeLinejoin: "round", color: color.fg3 },
  try: { display: "inline", borderWidth: 0, padding: 0, backgroundColor: "transparent", font: "inherit", color: { default: color.ice, ":hover": color.fg }, textDecoration: "underline", cursor: "pointer" },
  tag: { display: "inline-flex", alignItems: "center", flexShrink: 0, height: layout.rowCompact, borderRadius: shape.round, cornerShape: "round", borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, backgroundColor: color.raise, color: color.fg2, overflow: "hidden" },
  tagPicked: { color: color.fg, borderColor: color.rule2, backgroundColor: color.select },
  tagBtn: { appearance: "none", display: "inline-flex", alignItems: "center", gap: space.s1, height: "100%", paddingInline: space.s2, borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.select }, color: "inherit", font: "inherit", fontSize: t.sm, fontWeight: t.w500, whiteSpace: "nowrap", cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  clear: { appearance: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", height: "100%", paddingInlineStart: space.s0, paddingInlineEnd: space.s2, borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.select }, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  x: { width: space.s2, height: space.s2, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" },
  pane: { width: { default: "max-content", [media.phone]: `calc(100vw - 2 * ${space.s2})` }, maxWidth: `calc(100vw - 2 * ${space.s2})` },
  row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s1, paddingInline: space.s1, paddingBlock: space.s1 },
  or: { fontSize: t.sm, color: color.fg3, marginInlineEnd: space.s1 },
  chip: { appearance: "none", display: "inline-flex", alignItems: "center", gap: space.s1, height: layout.rowCompact, paddingInline: space.s2, borderRadius: shape.round, cornerShape: "round", borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: "transparent", ":hover": color.select }, color: color.fg2, font: "inherit", fontSize: t.sm, whiteSpace: "nowrap", cursor: "pointer", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  opt: { justifyContent: "space-between", gap: INSET },
  optText: { flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: space.s4, rowGap: space.s0 },
  optMain: { flex: "1 1 auto", overflowWrap: "break-word" },
  optSub: { fontSize: t.sm, color: color.fg3, minWidth: 0, overflowWrap: "break-word" },
  optSubCmp: { display: { default: null, [media.phone]: "none" } },
  optCmp: { appearance: "none", display: "inline-flex", alignItems: "center", position: "relative", zIndex: 1, flexShrink: 0, font: "inherit", fontSize: t.sm, fontWeight: t.w500, color: color.fg, cursor: "pointer", minHeight: { default: layout.rowCompact, [media.noHover]: layout.touch }, paddingInline: space.s3, marginInlineEnd: `calc(-1 * ${NUDGE})`, borderRadius: shape.round, cornerShape: "round", borderWidth: layout.hairline, borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: color.raise, ":hover": color.select }, boxShadow: depth.lift },
});
