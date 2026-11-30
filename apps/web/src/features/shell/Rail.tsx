// The rail (Level 3): lens, geography, layers and the catalog. Square checkboxes and text tabs.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { LayerId, Level, ViewSearch } from "@bludhaven/schema";
import { CATALOG, LAYER_INFO, domainOfId } from "@bludhaven/catalog";
import { useDetails } from "../../lib/data";
import type { Resolved } from "../../lib/view";
import type { Nav } from "./Workspace";
import { lazy, Suspense, useId } from "react";
import { useMoney } from "../money/useMoney";
import { helpOn, LEGACY_RESTROOMS, MAP_OVERLAYS, withOverlay, type MapOverlay } from "../../lib/overlays";

// The sponsor line and "Chip in" (ADR 0030): loaded only when one is switched on.
const SponsorFoot = lazy(() => import("../money/Sponsor").then((m) => ({ default: m.SponsorFoot })));

const LEVEL_LABEL: Partial<Record<Level, string>> = { tract: "Tracts", nta: "Neighborhoods", zip: "ZIPs" };

/** The overlays (lib/overlays), first in the drawer: any number can be on over any measure. */
const OVERLAY_INFO: Record<MapOverlay, { name: string; sub: string }> = {
  subwaymap: { name: "Subway map", sub: "Lines, stations and next trains" },
  trafficcams: { name: "Live traffic cameras", sub: "NYC DOT stills, every 2 seconds" },
  asp: { name: "Parking: street cleaning", sub: "Can I park here now, curb by curb" },
  help: { name: "Free help", sub: "Food, health, shelter, benefits, Wi-Fi, restrooms" },
};

function LayerRow({ id, on, toggle, notes, info }: { id: string; on: boolean; toggle: (id: LayerId) => void; notes?: string; info?: { name: string; sub: string } }) {
  const uid = useId();
  const l = info ?? LAYER_INFO[id];
  if (!l) return null;
  return (
    // A screen reader says the layer's name and whether it is on, then its line of detail.
    <div role="switch" tabIndex={0} aria-checked={on} aria-labelledby={`${uid}n`} aria-describedby={`${uid}d`} onClick={() => toggle(id)} title={notes}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(id); } }} {...stylex.props(s.layer)}>
      <span aria-hidden="true" {...stylex.props(s.box, on && s.boxOn)}>{on ? <span {...stylex.props(s.tick)} /> : null}</span>
      <span id={`${uid}n`} {...stylex.props(on ? s.nOn : s.n)}>{l.name}</span>
      <span id={`${uid}d`} {...stylex.props(s.sub)}>{l.sub}</span>
    </div>
  );
}

/**
 * The Layers drawer: lens, geography and every layer. It opens only when asked for (the Layers link)
 * and closes with Done. The Casefile's Case and Saved tabs are gone, as clutter:
 * Back undoes one step, and the search box lists recent searches.
 */
export function Rail({ search, r, nav, live }: { search: ViewSearch; r: Resolved; nav: Nav; live: string[] }) {
  const money = useMoney();
  return (
    <nav aria-label="Layers" {...stylex.props(s.rail, search.rail && s.railOpen)}>
      <div {...stylex.props(s.head)}>
        <b>Layers</b>
        <button type="button" onClick={() => nav({ rail: false }, { push: true })} {...stylex.props(s.done)}>Done</button>
      </div>
      <DataTab search={search} r={r} nav={nav} live={live} />
      {money.sponsor || money.chipIn ? <Suspense fallback={null}><SponsorFoot money={money} /></Suspense> : null}
    </nav>
  );
}

function DataTab({ search, r, nav, live }: { search: ViewSearch; r: Resolved; nav: Nav; live: string[] }) {
  const details = useDetails();
  const liveIds = live.filter((id) => id !== "rent" && id !== "geo" && id !== "nycha" && !(MAP_OVERLAYS as readonly string[]).includes(id) && id !== LEGACY_RESTROOMS && LAYER_INFO[id]);
  const toggle = (id: LayerId) => {
    const on = search.layers.includes(id);
    // One colored layer plus one overlay at a time keeps the map readable.
    const next = on ? search.layers.filter((l) => l !== id) : [...search.layers.filter((l) => !(LAYER_INFO[l]?.overlay && LAYER_INFO[id]?.overlay)), id];
    nav({ layers: next }, { push: true });
  };
  return (
    <div>
      <div {...stylex.props(s.grp)}>On the map</div>
      {MAP_OVERLAYS.filter((id) => id === "help" ? live.includes("help") || live.includes("restrooms") : id !== "asp" || live.includes(id)).map((id) => (
        <LayerRow key={id} id={id} on={id === "help" ? helpOn(search.layers) : search.layers.includes(id)} info={OVERLAY_INFO[id]} toggle={() => nav(withOverlay(search, id), { push: true })} />
      ))}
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
    borderRightWidth: "1px", borderRightStyle: "solid", borderRightColor: color.rule,
    overflowY: "auto",
    overflowX: "hidden",
    paddingBlock: "0 24px",
    display: { default: "block", [media.phone]: "none" },
  },
  // On phones the rail is a full-screen sheet, opened from the Layers button.
  railOpen: { display: "block", position: { default: "static", [media.phone]: "fixed" }, inset: { default: null, [media.phone]: 0 }, zIndex: { default: null, [media.phone]: 40 } },
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingInline: { default: "20px", [media.narrow]: "16px" }, height: "52px", color: color.fg,
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, position: "sticky", top: 0, backgroundColor: color.panel, zIndex: 1 },
  done: { borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: "transparent", color: color.fg, minHeight: "44px", paddingInline: "16px", fontSize: t.md },
  grp: { paddingBlock: "22px 8px", paddingInline: { default: "20px", [media.narrow]: "16px" }, fontSize: t.sm, color: color.fg2, fontWeight: t.w500, display: "flex", justifyContent: "space-between" },
  gap: { marginTop: "12px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  top: { paddingTop: "8px", alignItems: "center", position: "sticky", top: 0, backgroundColor: color.panel, zIndex: 1 },
  tablist: { display: "flex", gap: { default: "20px", [media.narrow]: "12px" } },
  shut: {
    marginLeft: "auto", display: { default: "grid", [media.phone]: "none" }, placeItems: "center", width: layout.hit, height: layout.hit, padding: 0,
    borderWidth: 0, backgroundColor: { default: "transparent", ":hover": color.raise }, color: { default: color.fg3, ":hover": color.fg }, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  num: { fontVariantNumeric: "tabular-nums", fontSize: t.sm, color: color.fg3 },
  tabs: { display: "flex", gap: { default: "20px", [media.narrow]: "12px" }, paddingInline: { default: "20px", [media.narrow]: "16px" }, paddingBottom: "10px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, marginBottom: "6px" },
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
  // An empty box when off, so the row reads as a switch. Longhands: the shorthand never reached the page.
  box: { width: "12px", height: "12px", borderWidth: "1px", borderStyle: "solid", borderColor: color.fg3, marginTop: "3px", display: "grid", placeItems: "center" },
  boxOn: { borderColor: color.fg2 },
  tick: { width: "6px", height: "6px", backgroundColor: color.fg },
  n: { color: color.fg2 },
  nOn: { color: color.fg },
  sub: { gridColumn: 2, fontSize: t.sm, color: color.fg3 },
  domain: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  dsum: { listStyle: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", paddingBlock: "12px", paddingInline: { default: "20px", [media.narrow]: "16px" }, color: color.fg2,
    "::-webkit-details-marker": { display: "none" }, ":hover": { color: color.fg, backgroundColor: color.raise },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  cat: {
    display: "flex", justifyContent: "space-between", gap: "12px", paddingBlock: "14px", paddingInline: { default: "20px", [media.narrow]: "16px" }, color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "none", backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
  },
});
