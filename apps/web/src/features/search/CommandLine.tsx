// The command line: ask in plain words, see how the question was understood as one editable line.
// The parse line is drawn from URL state, never from the question text, so changing the year,
// lens or layers rewrites it at once. ⌘K focuses the query from anywhere.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Link, TextButton } from "@bludhaven/ui";
import { span, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import type { Places } from "../../lib/data";
import { geocode, looksLikeAddress, nextSteps, parseQuestion, type Parsed } from "../../lib/parse";
import { stepLabel } from "../../lib/sets";
import type { Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";

interface AddressHit { id: number; label: string; lon: number; lat: number; tract: string | null; nta: string | null }

const pop = stylex.keyframes({ from: { opacity: 0, transform: "scale(0.95)" }, to: { opacity: 1, transform: "none" } });

const LEVEL_WORD: Record<string, string> = { tract: "census tracts", nta: "neighborhoods", zip: "ZIP codes" };

export function CommandLine({ boot, search, r, nav, places, level0, onPlace, onAsk, asking }: {
  boot: Boot; search: ViewSearch; r: Resolved; nav: Nav; places: Places | undefined; level0: boolean;
  onPlace: (p: NonNullable<Parsed["place"]>) => void;
  /** Send the question to Ask (the server): used when the local parser can't read it, or on ⌘↵. */
  onAsk: (q: string) => void; asking: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(search.q ?? "");
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => setQ(search.q ?? ""), [search.q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (e.key === "/" && tag !== "input") {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape" && tag !== "input") {
        if (search.sel.length) nav({ sel: [] }, { push: true });
        else if (search.focus) nav({ focus: undefined }, { push: true });
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [nav, search.sel.length, search.focus]);

  // Address typeahead from our own index (/api/v1/search), debounced 150 ms.
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [active, setActive] = useState(0);
  const picked = useRef<string | null>(null);
  useEffect(() => {
    if (q === picked.current || !looksLikeAddress(q) || q.trim().length < 4) return setHits([]);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/v1/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ data: AddressHit[] }>) : { data: [] as AddressHit[] }))
        .then((j: { data: AddressHit[] }) => { setHits(j.data ?? []); setActive(0); })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);
  const pick = (h: AddressHit) => {
    picked.current = h.label;
    setHits([]);
    setQ(h.label);
    setNote(null);
    nav({ q: h.label, rank: undefined, steps: [], focus: undefined }, { push: true });
    onPlace({ kind: "address", id: h.tract ?? "", name: h.label, center: [h.lon, h.lat] });
  };

  const submit = async (text: string, forceAsk = false) => {
    if (!text.trim()) return;
    if (forceAsk && !looksLikeAddress(text)) { setNote(null); return onAsk(text.trim()); }
    if (looksLikeAddress(text)) {
      if (hits[active]) return pick(hits[active]!);
      setNote("Finding the address…");
      const a = await geocode(text);
      if (!a) return setNote("That address wasn't found in New York City.");
      setNote(null);
      nav({ q: a.name, rank: undefined }, { push: true });
      return onPlace(a);
    }
    const p = parseQuestion(text, places);
    const steps = nextSteps(p, search.steps, /\b(rent|rents|price|prices|cost|change|rose)\b/i.test(text));
    if (steps) {
      setNote(null);
      return nav({ steps, q: text, focus: undefined, sel: [], rank: undefined, layers: ["rent", "boro"], ...(p.patch.lens ? { lens: p.patch.lens } : { lens: "amount" as const }),
        ...(p.patch.dollars ? { dollars: p.patch.dollars } : {}), level: "tract" }, { push: true });
    }
    if (!p.understood) {
      setNote(null);
      return onAsk(text.trim());
    }
    setNote(null);
    // A new question starts from rent alone; layers from an earlier question don't linger unless asked for.
    nav({ rank: undefined, steps: [], layers: ["rent", "boro"], cat: undefined, ...p.patch, q: text, ...(p.place ? {} : { sel: [], focus: undefined }) }, { push: true });
    if (p.place) onPlace(p.place);
  };

  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const sel = search.sel[0];
  const where = sel
    ? (() => {
        const [kind, id] = sel.split(":") as [string, string];
        if (!places) return kind === "tract" ? `Tract ${id}` : kind === "zip" ? `ZIP ${id}` : id;
        const tr = places?.tract[id];
        if (tr) return `${tr[0].replace("Census tract", "Tract")}, ${places?.nta[tr[1]]?.[0] ?? tr[2]}`;
        return places?.nta[id]?.[0] ?? `ZIP ${id}`;
      })()
    : search.focus && places
      ? (() => {
          const [kind, id] = search.focus.split(":") as [string, string];
          if (kind === "borough") return places.borough[id]?.[0] ?? id;
          const names = id.split("+").map((x) => places.nta[x]?.[0] ?? x);
          return names.length > 1 ? names[0]!.replace(/\s*\(.*\)$/, "") : names[0]!;
        })()
      : `all five boroughs, by ${LEVEL_WORD[r.info.level] ?? r.info.level}`;
  const overlay = search.layers.filter((l) => LAYER_INFO[l]?.overlay).map((l) => LAYER_INFO[l]!.name);
  const primary = !search.layers.includes("rent") ? search.layers.find((l) => LAYER_INFO[l]?.overlay) : undefined;
  const parts: [string, string, () => void][] = [
    ["Measure", primary ? (LAYER_INFO[primary]?.name ?? primary).toLowerCase() : r.lens === "change" ? `rent change ${r.basis === "nominal" ? "in nominal dollars" : "after inflation"}` : "median gross rent",
      () => (primary ? nav({ layers: ["rent", "boro"] }, { push: true }) : nav({ lens: r.lens === "change" ? "amount" : "change" }, { push: true }))],
    ...(overlay.length && !primary ? ([["With", overlay.join(", "), () => nav({ layers: ["rent", "boro"] }, { push: true })]] as [string, string, () => void][]) : []),
    ["Where", where, () => (sel ? nav({ sel: [] }, { push: true }) : search.focus ? nav({ focus: undefined }, { push: true }) : input.current?.focus())],
    ["When", primary ? "latest full year" : r.lens === "change" ? `${per(r.from)} to ${per(r.year)}` : per(r.year), () => document.querySelector<HTMLElement>('[role="slider"][aria-label="Year"]')?.focus()],
  ];

  const refreshed = boot.datasets.rent?.refreshed_at;
  return (
    <header {...stylex.props(s.cmd)}>
      <div {...stylex.props(s.brand)}>
        <i aria-hidden="true" {...stylex.props(s.mark)} />
        <a href="/" {...stylex.props(s.name)}>bludhaven</a>
        {level0 ? <Link sx={s.lyr} onClick={() => nav({ rail: true }, { push: true })}>Layers</Link> : null}
      </div>
      <div {...stylex.props(s.q)}>
        <form role="search" onSubmit={(e) => { e.preventDefault(); void submit(q); }} {...stylex.props(s.form)}>
          <span aria-hidden="true" {...stylex.props(s.prompt)}>⌘K</span>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false}
            role="combobox" aria-expanded={hits.length > 0} aria-controls="bh-address-list" aria-activedescendant={hits.length ? `bh-addr-${active}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(q, true); return; }
              if (!hits.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              if (e.key === "Escape") setHits([]);
            }}
            onBlur={() => setTimeout(() => setHits([]), 120)}
            aria-label="Ask about any place or dataset" placeholder="Ask about an address, a neighborhood, or anything in the data" {...stylex.props(s.input)} />
          {q.trim() && !hits.length ? (
            <button type="button" onClick={() => void submit(q, true)} disabled={asking} {...stylex.props(s.askBtn)} title="Ask (⌘↵)">{asking ? "Asking…" : "Ask ⌘↵"}</button>
          ) : null}
        </form>
        {hits.length && input.current ? createPortal(
          <ul id="bh-address-list" role="listbox" {...stylex.props(s.list)}
            style={{ left: input.current.getBoundingClientRect().left - 8, top: input.current.getBoundingClientRect().bottom + 6, width: Math.max(360, input.current.getBoundingClientRect().width * 0.7) }}>
            {hits.map((h, i) => (
              <li key={h.id} id={`bh-addr-${i}`} role="option" aria-selected={i === active} {...stylex.props(s.opt, i === active && s.optOn)}
                onMouseDown={(e) => { e.preventDefault(); pick(h); }} onMouseEnter={() => setActive(i)}>
                <span>{h.label}</span>
                <span {...stylex.props(s.optSub)}>{h.nta && places?.nta[h.nta] ? places.nta[h.nta]![0] : ""}</span>
              </li>
            ))}
          </ul>, document.body) : null}
        {search.steps.length ? (
          <ol {...stylex.props(s.steps)} aria-label="Question steps">
            {search.steps.map((st, i) => (
              <li key={i} {...stylex.props(s.step)}>
                {i ? <span {...stylex.props(s.sep)}>→</span> : null}
                <span {...stylex.props(s.stepN)}>{i + 1}</span>
                <span {...stylex.props(s.stepT, i === search.steps.length - 1 && s.stepOn)}>{stepLabel(st, search.steps)}</span>
                <button type="button" aria-label={`Remove step ${i + 1}`} {...stylex.props(s.x)}
                  onClick={() => nav({ steps: search.steps.slice(0, i) }, { push: true })}>×</button>
              </li>
            ))}
          </ol>
        ) : null}
        <div {...stylex.props(s.parse, search.steps.length > 0 && s.parseHidden)} aria-live="polite">
          {note ? <span {...stylex.props(s.note)}>{note}</span> : parts.map(([k, v, f], i) => (
            <span key={k} {...stylex.props(s.part)}>
              {i ? <span {...stylex.props(s.sep)}>/</span> : null}
              <span {...stylex.props(s.k)}>{k}</span>
              <button type="button" onClick={f} {...stylex.props(s.pv)}>{v}</button>
            </span>
          ))}
        </div>
      </div>
      <div {...stylex.props(s.phoneBtns)}>
        <TextButton sx={s.loc} onClick={() => nav({ rail: true }, { push: true })}>Layers</TextButton>
        <TextButton sx={s.loc} aria-label="Use my location" onClick={() => locate(places, onPlace, setNote, input)}>Near me</TextButton>
      </div>
      <div {...stylex.props(s.meta)}>
        <span {...stylex.props(s.fresh)}>
          {refreshed ? <>Updated {new Date(refreshed).toLocaleDateString("en-US", { month: "short", day: "numeric" })}<br /><a href="/changelog" {...stylex.props(s.chg)}>What changed</a></> : null}
        </span>
        <Link onClick={() => {
          navigator.clipboard?.writeText(location.href).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }}>{copied ? "Link copied" : "Share view"}</Link>
      </div>
    </header>
  );
}

/** "Use my location": the nearest tract centroid, computed in the browser. Coordinates never leave it. */
function locate(places: Places | undefined, onPlace: (p: NonNullable<Parsed["place"]>) => void, setNote: (s: string | null) => void, input: React.RefObject<HTMLInputElement | null>) {
  const off = () => {
    setNote("Location is off. Type an address or neighborhood.");
    input.current?.focus();
  };
  if (!navigator.geolocation || !places) return off();
  navigator.geolocation.getCurrentPosition((pos) => {
    const { longitude: x, latitude: y } = pos.coords;
    let best: [string, number] | undefined;
    for (const [id, t] of Object.entries(places.tract)) {
      const d = (t[3] - x) ** 2 * 0.58 + (t[4] - y) ** 2;
      if (!best || d < best[1]) best = [id, d];
    }
    if (!best || best[1] > 0.002) return setNote("You're outside New York City, so there is no tract to show.");
    const t = places.tract[best[0]]!;
    setNote(null);
    onPlace({ kind: "tract", id: best[0], name: t[0], center: [t[3], t[4]] });
  }, off, { maximumAge: 600_000, timeout: 8000 });
}

const s = stylex.create({
  cmd: {
    gridArea: "cmd", display: "grid", position: "relative", zIndex: 6, overflow: { default: "hidden", [media.phone]: "visible" },
    gridTemplateColumns: { default: `${layout.rail} minmax(0,1fr) ${layout.dossier}`, [media.narrow]: `${layout.railNarrow} minmax(0,1fr) ${layout.dossierNarrow}`, [media.phone]: "minmax(0,1fr) auto" },
    gridTemplateRows: { default: "1fr", [media.phone]: "44px auto" },
    alignItems: "stretch", borderBottom: `1px solid ${color.rule}`, backgroundColor: color.panel,
    paddingTop: { default: 0, [media.phone]: "env(safe-area-inset-top, 0px)" },
  },
  brand: { display: "flex", alignItems: "center", gap: "10px", paddingInline: "16px", borderRight: { default: `1px solid ${color.rule}`, [media.phone]: 0 } },
  mark: { width: "10px", height: "10px", backgroundColor: color.fg, display: "block", boxShadow: `4px 4px 0 ${color.fg3}` },
  name: { fontWeight: t.w600, fontSize: "15px", letterSpacing: "-0.01em", color: color.fg, textDecoration: "none" },
  lyr: { marginLeft: "auto", display: { default: "inline-block", [media.phone]: "none" } },
  q: { display: "flex", flexDirection: "column", justifyContent: "center", paddingInline: { default: "18px", [media.phone]: "16px" }, paddingBottom: { default: 0, [media.phone]: "4px" },
    minWidth: 0, gridColumn: { default: "auto", [media.phone]: "1 / -1" } },
  form: { display: "flex", alignItems: "center", gap: "10px", minWidth: 0 },
  prompt: { fontWeight: t.w500, fontSize: t.sm, color: color.fg3, display: { default: "inline", [media.noHover]: "none" } },
  input: {
    flex: 1, minWidth: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none", color: color.fg, padding: 0,
    fontSize: { default: t.lg, [media.phone]: t.touchInput }, lineHeight: { default: "24px", [media.phone]: "44px" }, height: { default: "24px", [media.phone]: "44px" },
    "::placeholder": { color: color.fg3 },
  },
  // One line on wide screens (never spilling over the map); it wraps on phones, where the bar grows.
  parse: { display: { default: "flex", [media.phone]: "block" }, alignItems: "center", flexWrap: { default: "nowrap", [media.phone]: "wrap" }, overflow: { default: "hidden", [media.phone]: "visible" }, whiteSpace: { default: "nowrap", [media.phone]: "normal" }, fontSize: t.sm, lineHeight: "18px", minHeight: layout.hit, color: color.fg3, marginTop: "2px",
    paddingLeft: { default: "32px", [media.noHover]: 0 } },
  part: { display: { default: "inline-flex", [media.phone]: "inline" }, alignItems: "center" },
  sep: { marginInline: { default: "10px", [media.phone]: "6px" }, color: color.rule2 },
  k: { color: color.fg3, marginRight: "5px", display: { default: "inline", [media.phone]: "none" } },
  pv: {
    borderWidth: 0, backgroundColor: "transparent", paddingBlock: "3px 2px", paddingInline: 0, minHeight: { default: layout.hit, [media.phone]: 0 }, color: color.fg,
    borderBottom: `1px dotted ${color.fg3}`, borderBottomColor: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.ice } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, textAlign: "left",
  },
  note: { color: color.fg2 },
  askBtn: { flex: "none", borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, display: { default: "inline", [media.noHover]: "none" } },
  list: { position: "fixed", zIndex: 50, margin: 0, padding: "4px 0", listStyle: "none", backgroundColor: color.panel, border: `1px solid ${color.rule2}`,
    transformOrigin: "top left", animationName: pop, animationDuration: motion.tooltip, animationTimingFunction: motion.easeOut },
  opt: { display: "flex", justifyContent: "space-between", gap: "16px", paddingInline: "12px", minHeight: "32px", alignItems: "center", fontSize: t.md, color: color.fg2, cursor: "pointer" },
  optOn: { backgroundColor: color.raise, color: color.fg },
  optSub: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  steps: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", alignItems: "center", fontSize: t.sm, color: color.fg3,
    minHeight: layout.hit, marginTop: "2px", paddingLeft: { default: "32px", [media.noHover]: 0 } },
  step: { display: "inline-flex", alignItems: "center", gap: "6px" },
  stepN: { fontVariantNumeric: "tabular-nums", color: color.fg3 },
  stepT: { color: color.fg2 },
  stepOn: { color: color.fg },
  x: { borderWidth: 0, backgroundColor: "transparent", padding: 0, width: "20px", height: layout.hit, color: { default: color.fg3, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  parseHidden: { display: "none" },
  caption: { margin: 0, fontSize: t.sm, color: color.fg2, paddingLeft: { default: "32px", [media.noHover]: 0 }, lineHeight: 1.35, paddingBottom: "4px" },
  phoneBtns: { display: { default: "none", [media.phone]: "flex" }, gap: "8px", gridRow: "1", gridColumn: "2", alignSelf: "center", marginRight: "16px" },
  loc: { display: "block", border: `1px solid ${color.rule2}`,
    paddingInline: "12px", minHeight: layout.touch, fontSize: t.md, color: color.fg },
  meta: { whiteSpace: "nowrap", display: { default: "flex", [media.phone]: "none" }, alignItems: "center", justifyContent: "space-between", gap: "12px", paddingInline: "16px",
    borderLeft: `1px solid ${color.rule}`, fontSize: t.sm, color: color.fg3 },
  fresh: { lineHeight: 1.35, whiteSpace: "normal" },
  chg: { color: color.fg3, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg2 } },
});
