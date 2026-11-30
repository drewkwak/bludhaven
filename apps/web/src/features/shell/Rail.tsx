// The rail (Level 3): lens, geography, layers and the catalog. Square checkboxes and text tabs.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { LayerId, Level, ViewSearch } from "@bludhaven/schema";
import { CATALOG, LAYER_INFO, domainOfId } from "@bludhaven/catalog";
import { lazy, Suspense, useState } from "react";
import { useDetails } from "../../lib/data";
import { useCase } from "../../lib/casefile";
import type { Resolved } from "../../lib/view";
import type { Nav } from "./Workspace";
import { setRailShut, takeRailTab } from "./railShut";
import { useMoney } from "../money/useMoney";

// The case file's tabs open on a click; their code loads then.
const CaseTab = lazy(() => import("../casefile/CaseTab").then((m) => ({ default: m.CaseTab })));
const SavedTab = lazy(() => import("../casefile/CaseTab").then((m) => ({ default: m.SavedTab })));
// The sponsor line and "Chip in" (ADR 0030): loaded only when one is switched on.
const SponsorFoot = lazy(() => import("../money/Sponsor").then((m) => ({ default: m.SponsorFoot })));

const LEVEL_LABEL: Partial<Record<Level, string>> = { tract: "Tracts", nta: "Neighborhoods", zip: "ZIPs" };

function LayerRow({ id, on, toggle, notes }: { id: string; on: boolean; toggle: (id: LayerId) => void; notes?: string }) {
  const l = LAYER_INFO[id];
  if (!l) return null;
  return (
    <div role="switch" tabIndex={0} aria-checked={on} onClick={() => toggle(id)} title={notes}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(id); } }} {...stylex.props(s.layer)}>
      <span {...stylex.props(s.box, on && s.boxOn)}>{on ? <span {...stylex.props(s.tick)} /> : null}</span>
      <span {...stylex.props(on ? s.nOn : s.n)}>{l.name}</span>
      <span {...stylex.props(s.sub)}>{l.sub}</span>
    </div>
  );
}

/** The Casefile (interaction model v4): the left drawer with the case's steps, saved cases, and the
 * Data tab (lens, geography and every layer), which is what the rail used to be. */
export function Rail({ search, r, nav, live, current }: { search: ViewSearch; r: Resolved; nav: Nav; live: string[]; current: Record<string, string | number> }) {
  const { steps } = useCase();
  const [tab, setTab] = useState<"case" | "saved" | "data" | null>(takeRailTab);
  const shown = tab ?? (steps.length > 1 ? "case" : "data");
  const money = useMoney();
  return (
    <nav aria-label="Casefile" {...stylex.props(s.rail, search.rail && s.railOpen)}>
      <div {...stylex.props(s.phoneHead)}>
        <b>Casefile</b>
        <button type="button" onClick={() => nav({ rail: false }, { push: true })} {...stylex.props(s.done)}>Done</button>
      </div>
      <div {...stylex.props(s.tabs, s.top)}>
        <div role="tablist" aria-label="Casefile" {...stylex.props(s.tablist)}>
          {(["case", "saved", "data"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={shown === k} onClick={() => setTab(k)} {...stylex.props(s.tab, shown === k && s.tabOn)}>
              {k === "case" ? `Case${steps.length ? ` · ${steps.length}` : ""}` : k === "saved" ? "Saved" : "Data"}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Hide the sidebar" title={"Hide the sidebar (\\)"} onClick={() => setRailShut(true)} {...stylex.props(s.shut)}>
          <PanelIcon />
        </button>
      </div>
      {shown === "case" ? <Suspense fallback={null}><CaseTab nav={nav} current={current} /></Suspense>
        : shown === "saved" ? <Suspense fallback={null}><SavedTab nav={nav} /></Suspense> : <DataTab search={search} r={r} nav={nav} live={live} />}
      {money.sponsor || money.chipIn ? <Suspense fallback={null}><SponsorFoot money={money} /></Suspense> : null}
    </nav>
  );
}

/** A panel with its left column marked: the sidebar. Drawn in the text color. */
export function PanelIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      <path d="M6 2.5v11" />
    </svg>
  );
}

function DataTab({ search, r, nav, live }: { search: ViewSearch; r: Resolved; nav: Nav; live: string[] }) {
  const details = useDetails();
  const liveIds = live.filter((id) => id !== "rent" && id !== "geo" && id !== "nycha" && LAYER_INFO[id]);
  const toggle = (id: LayerId) => {
    const on = search.layers.includes(id);
    // One colored layer plus one overlay at a time keeps the map readable.
    const next = on ? search.layers.filter((l) => l !== id) : [...search.layers.filter((l) => !(LAYER_INFO[l]?.overlay && LAYER_INFO[id]?.overlay)), id];
    nav({ layers: next }, { push: true });
  };
  return (
    <div>
      <div {...stylex.props(s.grp)}>Lens</div>
      <div {...stylex.props(s.tabs)} role="group" aria-label="Lens">
        {(["amount", "change"] as const).map((l) => (
          <button key={l} type="button" aria-pressed={r.lens === l} disabled={l === "change" && r.info.baselines.length === 0}
            onClick={() => nav({ lens: l }, { push: true })} {...stylex.props(s.tab, r.lens === l && s.tabOn)}>
            {l === "amount" ? "Amount" : "Change"}
          </button>
        ))}
      </div>
      <div {...stylex.props(s.grp)}>Geography</div>
      <div {...stylex.props(s.tabs)} role="group" aria-label="Geography">
        {(["tract", "nta", "zip"] as const).map((l) => (
          <button key={l} type="button" aria-pressed={r.info.level === l} onClick={() => nav({ level: l, sel: [] }, { push: true })}
            {...stylex.props(s.tab, r.info.level === l && s.tabOn)}>
            {LEVEL_LABEL[l]}
          </button>
        ))}
      </div>
      <div {...stylex.props(s.grp)}>
        Layers <span {...stylex.props(s.num)}>{liveIds.length} datasets</span>
      </div>
      {(["rent", "boro"] as const).map((id) => <LayerRow key={id} id={id} on={search.layers.includes(id)} toggle={toggle} />)}
      {CATALOG.map((c) => {
        const ids = liveIds.filter((id) => domainOfId(id) === c.domain);
        if (!ids.length) return null;
        const onHere = ids.filter((id) => search.layers.includes(id)).length;
        return (
          <details key={c.domain} open={onHere > 0 || undefined} {...stylex.props(s.domain)}>
            <summary {...stylex.props(s.dsum)}>
              <span>{c.name}</span>
              <span {...stylex.props(s.num)}>{onHere ? `${onHere} on · ` : ""}{ids.length}</span>
            </summary>
            {ids.map((id) => <LayerRow key={id} id={id} on={search.layers.includes(id)} toggle={toggle} notes={details?.[id]?.notes} />)}
          </details>
        );
      })}
      <a href="/catalog" {...stylex.props(s.cat, s.gap)}><span>Catalog: sources, coverage and licences</span><span {...stylex.props(s.num)}>→</span></a>
    </div>
  );
}

const s = stylex.create({
  rail: {
    gridArea: "rail",
    backgroundColor: color.panel,
    borderRight: `1px solid ${color.rule}`,
    overflowY: "auto",
    overflowX: "hidden",
    paddingBlock: "0 24px",
    display: { default: "block", [media.phone]: "none" },
  },
  // On phones the rail is a full-screen sheet, opened from the Layers button.
  railOpen: { display: "block", position: { default: "static", [media.phone]: "fixed" }, inset: { default: null, [media.phone]: 0 }, zIndex: { default: null, [media.phone]: 40 } },
  phoneHead: { display: { default: "none", [media.phone]: "flex" }, alignItems: "center", justifyContent: "space-between", paddingInline: "20px", height: "52px",
    borderBottom: `1px solid ${color.rule}`, position: "sticky", top: 0, backgroundColor: color.panel, zIndex: 1 },
  done: { border: `1px solid ${color.rule2}`, backgroundColor: "transparent", color: color.fg, minHeight: "44px", paddingInline: "16px", fontSize: t.md },
  grp: { paddingBlock: "22px 8px", paddingInline: { default: "20px", [media.narrow]: "16px" }, fontSize: t.sm, color: color.fg2, fontWeight: t.w500, display: "flex", justifyContent: "space-between" },
  gap: { marginTop: "12px", borderTop: `1px solid ${color.rule}` },
  top: { paddingTop: "8px", alignItems: "center", position: "sticky", top: 0, backgroundColor: color.panel, zIndex: 1 },
  tablist: { display: "flex", gap: { default: "20px", [media.narrow]: "12px" } },
  shut: {
    marginLeft: "auto", display: { default: "grid", [media.phone]: "none" }, placeItems: "center", width: layout.hit, height: layout.hit, padding: 0,
    borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  num: { fontVariantNumeric: "tabular-nums", fontSize: t.sm, color: color.fg3 },
  tabs: { display: "flex", gap: { default: "20px", [media.narrow]: "12px" }, paddingInline: { default: "20px", [media.narrow]: "16px" }, paddingBottom: "10px", borderBottom: `1px solid ${color.rule}`, marginBottom: "6px" },
  tab: {
    borderWidth: 0, backgroundColor: "transparent", paddingBlock: "6px", paddingInline: 0, color: { default: color.fg2, ":hover": color.fg },
    position: "relative", fontSize: t.md, minHeight: layout.hit, whiteSpace: "nowrap",
    ":disabled": { opacity: 0.4, cursor: "default" },
  },
  tabOn: {
    color: { default: color.fg, ":hover": color.fg },
    "::after": { content: '""', position: "absolute", left: 0, right: 0, bottom: "-11px", height: "1px", backgroundColor: color.fg },
  },
  layer: {
    display: "grid", gridTemplateColumns: "12px 1fr", columnGap: "12px", rowGap: "2px", paddingBlock: "10px", paddingInline: { default: "20px", [media.narrow]: "16px" }, cursor: "pointer",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-2px",
  },
  box: { width: "12px", height: "12px", border: `1px solid ${color.rule2}`, marginTop: "3px", display: "grid", placeItems: "center" },
  boxOn: { borderColor: color.fg2 },
  tick: { width: "6px", height: "6px", backgroundColor: color.fg },
  n: { color: color.fg2 },
  nOn: { color: color.fg },
  sub: { gridColumn: 2, fontSize: t.sm, color: color.fg3 },
  domain: { borderTop: `1px solid ${color.rule}` },
  dsum: { listStyle: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", paddingBlock: "12px", paddingInline: { default: "20px", [media.narrow]: "16px" }, color: color.fg2,
    "::-webkit-details-marker": { display: "none" }, ":hover": { color: color.fg, backgroundColor: color.raise },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  cat: {
    display: "flex", justifyContent: "space-between", gap: "12px", paddingBlock: "14px", paddingInline: { default: "20px", [media.narrow]: "16px" }, color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "none", backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
  },
});
