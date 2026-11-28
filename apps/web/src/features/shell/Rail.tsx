// The rail (Level 3): lens, geography, layers and the catalog. Square checkboxes and text tabs.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { LayerId, Level, ViewSearch } from "@bludhaven/schema";
import { CATALOG, LAYER_INFO } from "@bludhaven/catalog";
import type { Resolved } from "../../lib/view";
import type { Nav } from "./Workspace";

const LEVEL_LABEL: Partial<Record<Level, string>> = { tract: "Tracts", nta: "Neighborhoods", zip: "ZIPs" };

export function Rail({ search, r, nav }: { search: ViewSearch; r: Resolved; nav: Nav }) {
  const toggle = (id: LayerId) => {
    const on = search.layers.includes(id);
    // One colored layer plus one overlay at a time keeps the map readable.
    const next = on ? search.layers.filter((l) => l !== id) : [...search.layers.filter((l) => !(LAYER_INFO[l]?.overlay && LAYER_INFO[id]?.overlay)), id];
    nav({ layers: next }, { push: true });
  };
  return (
    <nav aria-label="Lens and layers" {...stylex.props(s.rail)}>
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
        Layers <span {...stylex.props(s.num)}>{search.layers.length} of {Object.keys(LAYER_INFO).length}</span>
      </div>
      {(Object.entries(LAYER_INFO) as [LayerId, (typeof LAYER_INFO)[LayerId]][]).map(([id, l]) => {
        const on = search.layers.includes(id);
        return (
          <div key={id} role="switch" tabIndex={0} aria-checked={on} onClick={() => toggle(id)}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), toggle(id))} {...stylex.props(s.layer)}>
            <span {...stylex.props(s.box, on && s.boxOn)}>{on ? <span {...stylex.props(s.tick)} /> : null}</span>
            <span {...stylex.props(on ? s.nOn : s.n)}>{l.name}</span>
            <span {...stylex.props(s.sub)}>{l.sub}</span>
          </div>
        );
      })}
      <div {...stylex.props(s.grp, s.gap)}>
        Catalog <span {...stylex.props(s.num)}>{CATALOG.reduce((a, c) => a + c.live, 0)} live</span>
      </div>
      {CATALOG.map((c) => (
        <a key={c.domain} href={`/catalog#${c.domain}`} {...stylex.props(s.cat)}>
          <span>{c.name}</span>
          <span {...stylex.props(s.num)}>{c.live || "planned"}</span>
        </a>
      ))}
    </nav>
  );
}

const s = stylex.create({
  rail: {
    gridArea: "rail",
    backgroundColor: color.panel,
    borderRight: `1px solid ${color.rule}`,
    overflow: "auto",
    paddingBlock: "8px 16px",
    display: { default: "block", [media.phone]: "none" },
  },
  grp: { paddingBlock: "14px 6px", paddingInline: "16px", fontSize: t.sm, color: color.fg2, fontWeight: t.w500, display: "flex", justifyContent: "space-between" },
  gap: { marginTop: "10px" },
  num: { fontVariantNumeric: "tabular-nums", fontSize: t.sm, color: color.fg3 },
  tabs: { display: "flex", gap: "18px", paddingInline: "16px", paddingBottom: "8px", borderBottom: `1px solid ${color.rule}`, marginBottom: "4px" },
  tab: {
    borderWidth: 0, backgroundColor: "transparent", paddingBlock: "6px", paddingInline: 0, color: { default: color.fg2, ":hover": color.fg },
    position: "relative", fontSize: t.md, minHeight: layout.hit,
    ":disabled": { opacity: 0.4, cursor: "default" },
  },
  tabOn: {
    color: { default: color.fg, ":hover": color.fg },
    "::after": { content: '""', position: "absolute", left: 0, right: 0, bottom: "-9px", height: "1px", backgroundColor: color.fg },
  },
  layer: {
    display: "grid", gridTemplateColumns: "12px 1fr", columnGap: "10px", paddingBlock: "7px", paddingInline: "16px", cursor: "pointer",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` }, outlineOffset: "-2px",
  },
  box: { width: "12px", height: "12px", border: `1px solid ${color.rule2}`, marginTop: "3px", display: "grid", placeItems: "center" },
  boxOn: { borderColor: color.fg2 },
  tick: { width: "6px", height: "6px", backgroundColor: color.fg },
  n: { color: color.fg2 },
  nOn: { color: color.fg },
  sub: { gridColumn: 2, fontSize: t.sm, color: color.fg3 },
  cat: {
    display: "flex", justifyContent: "space-between", paddingBlock: "5px", paddingInline: "16px", color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "none", backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
  },
});
