// Several measures in one place (ADR 0028): MeasurePanel lists measures, add/remove controls,
// tract-level pair cards with scatter plots, and resident demographics.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useState } from "react";
import { ink } from "@bludhaven/ui/tokens/ink";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { MeasureRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { canonical, defOf, loadPickable, lower, MAX_MEASURES, pairsOf, refKey, relateQuery, vsCity, type MeasureSeries, type Pair } from "../../lib/measures";
import { loadMeasures } from "../../lib/measuresLoad";
import { parseFocus, tractsIn } from "../../lib/stats";
import { intlLocale } from "../../lib/i18n";
import type { Nav } from "../shell/Workspace";
import { Answer, s as as } from "./Answer";
import { People } from "./Dossier";
import { m as msg } from "../../paraglide/messages.js";

const P = ink;
export const SERIES = [P.overlay, P.change[6]!, P.change[0]!, P.amount[5]!] as const;
const and = (xs: string[]) => new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(xs);
const lowerFirst = (x: string) => (/^[A-Z][a-z]/.test(x) ? x[0]!.toLowerCase() + x.slice(1) : x);

/** Stub kept while Workspace removes the gated side-stage path. */
export function MeasureStage(_props?: Record<string, unknown>) {
  return null;
}

function againstCity(m: Pick<MeasureSeries, "here" | "city" | "few" | "years" | "from">): string {
  if (m.few) return msg.pl2_ms_few();
  let h = 0, c = 0;
  m.here.forEach((x, i) => { const y = m.city[i]; if (x != null && y != null && m.years[i]! >= m.from) { h += x; c += y; } });
  return vsCity(h, c) || msg.pl2_ms_no_city();
}

function PairDots({ p, i, j }: { p: Pair; i: number; j: number }) {
  const W = 300, H = 180, L = 8, B = 8;
  const mx = Math.max(...p.points.map((q) => q.x)) || 1, my = Math.max(...p.points.map((q) => q.y)) || 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={msg.pl2_ms_dots_aria({ n: String(p.n), a: p.a.def.label, b: p.b.def.label })} {...stylex.props(s.svg)}>
      <path d={`M${L} 4V${H - B}H${W - 4}`} fill="none" stroke={P.chart.rule2} />
      {p.points.map((q) => <circle key={q.id} cx={L + (q.x / mx) * (W - L - 10)} cy={H - B - (q.y / my) * (H - B - 10)} r={3.5} fill={P.chart.point} />)}
      <text x={W - 4} y={H - B - 4} textAnchor="end" fontSize={11} fill={SERIES[i]}>{`${i + 1} →`}</text>
      <text x={L + 4} y={14} fontSize={11} fill={SERIES[j]}>{`↑ ${j + 1}`}</text>
    </svg>
  );
}

export function MeasurePanel({ boot, places, focusId, refs: given, nav }: { boot: Boot; places: Places | undefined; focusId: string | undefined; refs: MeasureRef[]; nav: Nav }) {
  const pick = useAsync(loadPickable, []).data ?? [];
  const canon = useMemo(() => (pick.length ? given.map((r) => canonical(r, pick)) : []), [pick, given.map(refKey).join(",")]);
  const refs = canon.length ? canon : given;
  const focus = parseFocus(focusId, places);
  const tracts = useMemo(() => (focus && places ? [...tractsIn(focus, places)].sort() : []), [focus?.id, places]);
  const wide = useMemo(() => (focus?.kind === "nta" && places && focus.boroughId ? { name: focus.borough, tracts: [...tractsIn({ kind: "borough", id: focus.boroughId }, places)] } : undefined), [focus?.id, places]);
  const data = useAsync(tracts.length && canon.length ? () => loadMeasures(boot, canon, tracts, wide) : null, [canon.map(refKey).join(","), tracts.length, tracts[0], wide?.name]).data;
  const series = data?.map((m, i) => (m ? { m, i } : null)).filter((x): x is { m: MeasureSeries; i: number } => !!x);
  const missing = data ? canon.filter((_, i) => !data[i]) : [];
  const loading = focusId ? !places || (!!focus && !data) : false;
  const name = focus?.name.replace(/\s*\(.*\)$/, "") ?? msg.pl2_this_place();

  const settled = canon.map(refKey).join(",");
  useEffect(() => { if (settled && settled !== given.map(refKey).join(",")) nav({ query: relateQuery(canon) }); }, [settled]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const pairs = useMemo(() => (series ? pairsOf(series.map((x) => x.m), name) : []), [series, name]);
  const keys = new Set(refs.map(refKey));
  const set = (next: MeasureRef[]) => {
    if (next.length >= 2) return nav({ query: relateQuery(next) }, { push: true });
    const one = next[0];
    nav({ query: undefined, layers: one ? [one.dataset, "boro"] : ["rent", "boro"], cat: one?.cat }, { push: true });
  };
  const idx = (m: MeasureSeries) => series!.find((x) => x.m === m)!.i;
  const linkN = pairs.filter((p) => p.kind === "link").length, maybeN = pairs.filter((p) => p.kind === "maybe").length;
  return (
    <Answer
      label={msg.pl2_ms_label({ name })}
      kick={msg.pl2_ms_kick({ c: refs.length, n: String(refs.length), name })}
      headline={!focus && !loading ? msg.pl2_ms_pick() : !series ? msg.pl2_ms_lining({ c: refs.length, n: String(refs.length), name }) : series.length ? msg.pl2_ms_against({ name, items: series.map((x) => msg.pl2_ms_item({ label: lowerFirst(x.m.def.label), verdict: againstCity(x.m) })).join("; ") }) : name}
      lede={[msg.pl2_ms_lede(), ...(pairs.length ? [pairs.length === 1 ? msg.pl2_ms_pairs_one({ tag: pairs[0]!.tag }) : linkN ? msg.pl2_ms_pairs_link({ n: String(linkN), total: String(pairs.length) }) : maybeN ? msg.pl2_ms_pairs_maybe({ n: String(maybeN), total: String(pairs.length) }) : msg.pl2_ms_pairs_none()] : [])].join(" ")}
      note={missing.length ? msg.pl2_ms_missing({ c: missing.length, list: and(missing.map((m) => defOf(m, pick).label)) }) : undefined}
    >
      <ol {...stylex.props(s.list)} aria-label={msg.pl2_ms_measures()}>
        {refs.map((r, i) => (
          <li key={refKey(r)} {...stylex.props(s.item)}>
            <span {...stylex.props(s.badge)} style={{ borderColor: SERIES[i] }}>{i + 1}</span>
            <span {...stylex.props(s.itemName)}>{defOf(r, pick).label}</span>
            <button type="button" aria-label={msg.pl2_ms_remove({ label: defOf(r, pick).label })} onClick={() => set(refs.filter((_, k) => k !== i))} {...stylex.props(s.x)}>×</button>
          </li>
        ))}
      </ol>
      {refs.length < MAX_MEASURES ? (
        <div {...stylex.props(s.addWrap)}>
          <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} {...stylex.props(s.add)}>
            <span aria-hidden="true" {...stylex.props(s.plus)}>+</span> {msg.pl2_ms_add()}
          </button>
          {adding ? (
            <div role="group" aria-label={msg.pl2_ms_to_add()} {...stylex.props(as.next)}>
              {pick.filter((m) => !keys.has(refKey(m.ref))).map((m) => (
                <button key={refKey(m.ref)} type="button" onClick={() => { setAdding(false); set([...refs, m.ref]); }} {...stylex.props(as.chip)}>{m.label}</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      {pairs.length ? <h3 {...stylex.props(s.h3)}>{msg.pl2_ms_same_tracts()}</h3> : null}
      {pairs.map((p, k) => (
        <div key={k} {...stylex.props(s.card)}>
          <span {...stylex.props(s.pairName)}>{msg.pl2_ms_pair({ i: String(idx(p.a) + 1), j: String(idx(p.b) + 1), a: p.a.def.label, b: lower(p.b.def.label) })}</span>
          <span {...stylex.props(s.tag, p.kind === "few" && s.tagFew, p.kind === "link" && s.tagLink)}>{p.tag}</span>
          <p {...stylex.props(s.words)}>{p.words}</p>
          {p.kind !== "few" ? (
            <>
              <button type="button" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)} {...stylex.props(s.more)}>
                {open === k ? msg.pl2_ms_hide() : msg.pl2_ms_see({ n: String(p.n) })}
              </button>
              {open === k ? <PairDots p={p} i={idx(p.a)} j={idx(p.b)} /> : null}
            </>
          ) : null}
        </div>
      ))}
      {focusId?.startsWith("nta:") ? <People boot={boot} level="nta" id={focusId.slice(4)} /> : null}
    </Answer>
  );
}

const s = stylex.create({
  svg: { display: "block", width: "100%", height: "auto", maxHeight: "46vh" },
  badge: { display: "inline-grid", placeItems: "center", minWidth: layout.hit, height: layout.hit, fontSize: t.xs, fontWeight: t.w600, color: color.fg, borderWidth: "2px", borderStyle: "solid", borderRadius: "50%", cornerShape: "round", flexShrink: 0 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: space.s1 },
  item: { display: "flex", alignItems: "center", gap: space.s2, minHeight: layout.row, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  itemName: { flex: 1, fontSize: t.md, color: color.fg },
  x: { font: "inherit", fontSize: t.lg, lineHeight: 1, minWidth: layout.touch, minHeight: layout.touch, borderWidth: 0, cursor: "pointer", backgroundColor: { default: "transparent", ":hover": color.raise }, color: { default: color.fg3, ":hover": color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  addWrap: { marginTop: space.s3 },
  add: { font: "inherit", fontSize: t.md, color: { default: color.fg, ":hover": color.fg }, cursor: "pointer", width: "100%", textAlign: "start", backgroundColor: { default: "transparent", ":hover": color.raise }, borderRadius: shape.round, cornerShape: "round", borderWidth: "1px", borderStyle: "dashed", borderColor: color.edge2, paddingBlock: space.s3, paddingInline: space.s3, minHeight: layout.touch, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  plus: { color: color.ice, fontSize: t.lg, marginInlineEnd: space.s1 },
  h3: { margin: `${space.s5} 0 ${space.s2}`, fontSize: t.md, fontWeight: t.w500, color: color.fg },
  card: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.s2, paddingBlock: space.s3, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  pairName: { fontSize: t.sm, color: color.fg3 },
  tag: { fontSize: t.xs, color: color.fg2, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, paddingBlock: space.s0, paddingInline: space.s2 },
  tagFew: { color: color.fg2, borderStyle: "dashed" },
  tagLink: { color: color.ice, borderColor: color.ice },
  words: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lh, textWrap: "pretty" },
  more: { font: "inherit", fontSize: t.sm, color: { default: color.fg2, ":hover": color.fg }, cursor: "pointer", padding: 0, minHeight: layout.hit, backgroundColor: "transparent", borderWidth: 0, textDecoration: "underline", textUnderlineOffset: "3px" },
});
