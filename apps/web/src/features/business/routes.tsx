// /biz/{id}: business dossier route + page (ADR 0024). Loaded lazily on its own chunk.
import * as stylex from "@stylexjs/stylex";
import { getRouteApi } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { count } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { DossierPage, Empty, Facts, LinkList, Missing, Section, pageStyles as ps } from "../dossier/Page";
import { NY_DATE, prettyAddress } from "../dossier/format";
import { businessTitle } from "../../lib/businessSearch";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { criticalOf, groupOf, plainOf, SHARE, tierOf, uncommonSerious, type Group, type Tier } from "../../lib/foodRules";
import { DonateCard, DonateNudge } from "../money/Ask";
import { m } from "../../paraglide/messages.js";
import { cityRecord, sourceSets } from "./records";
import { ScoreScale } from "./ScoreScale";
import type { BusinessResult, BusinessView } from "./types";
import { flagsOf, gradeNow, inspectionWords, isClosure, scoreBand, type Flag, type GradeNow } from "./words";

const r = getRouteApi("/biz/$id");
const SHOWN = 12;
const correctionHref = (id: string) => `/suggest?kind=correction&page=${encodeURIComponent(`/biz/${id}`)}`;
const GROUP: Record<Group, () => string> = {
  temp: m.biz_g_temp, source: m.biz_g_source, pests: m.biz_g_pests, contam: m.biz_g_contam,
  hygiene: m.biz_g_hygiene, cleaning: m.biz_g_cleaning, upkeep: m.biz_g_upkeep, training: m.biz_g_training, signs: m.biz_g_signs,
};
const TIER: Record<Tier, () => string> = { hazard: m.biz_tier_hazard, critical: m.biz_tier_critical, general: m.biz_tier_general, unscored: m.biz_tier_unscored };
const pctOf = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "percent" }).format(n / 100);
const day = (d: string) => NY_DATE(`${d}T12:00:00Z`);
const bt = { b: (c: ReactNode) => <b {...stylex.props(ps.b)}>{c}</b> };

export function BusinessRoute() {
  const res = r.useLoaderData() as BusinessResult;
  if (!res.ok) return <Missing title={m.biz_unread()} body={res.error} />;
  if ("missing" in res.v) {
    return res.v.missing === "data"
      ? <Missing title={m.biz_unbuilt()} body={m.biz_unbuilt_body()} />
      : <Missing title={m.biz_missing()} body={m.biz_missing_body()} />;
  }
  return <BusinessPage v={res.v} />;
}

function BusinessPage({ v }: { v: BusinessView }) {
  const b = v.b, food = !!b.inspections, title = businessTitle(b.name);
  const address = [prettyAddress(b.address), b.boro, b.zip].filter(Boolean).join(", ");
  const g = food ? gradeNow(b.inspections!, v.actions) : null;
  const record = cityRecord(b);
  const idCell = record ? <a href={localHref(record.href)} target="_blank" rel="noreferrer" {...stylex.props(ps.a)}>{b.id}</a> : b.id;
  const latest = Object.values(v.as_of).sort().slice(-1)[0];
  const when = latest ? m.biz_on({ date: day(latest) }) : m.biz_recently();

  return (
    <DossierPage
      trail={[{ href: "/", label: m.biz_crumb_city() }, { label: m.biz_crumb() }, { label: title }]}
      kind={food ? m.biz_kind_food() : m.biz_kind_other()}
      title={title}
      where={<>{address || m.biz_no_address()}{b.what ? <span {...stylex.props(ps.dim)}> · {b.what}</span> : null}</>}
      lede={food ? <FoodLede v={v} g={g!} /> : <DcwpLede v={v} />}
      actions={
        <>
          {b.bbl ? <a href={localHref(`/b/${b.bbl}`)} {...stylex.props(ps.action)}>{m.biz_open_building()}</a> : null}
          {b.lon != null && b.lat != null ? <a href={localHref(`/?z=17/${b.lat}/${b.lon}`)} {...stylex.props(ps.action)}>{m.biz_show_map()}</a> : null}
          {record ? <a href={localHref(record.href)} target="_blank" rel="noreferrer" {...stylex.props(ps.action)}>{record.label}</a> : null}
        </>
      }
      main={food ? <FoodMain v={v} g={g!} /> : <DcwpMain v={v} />}
      side={
        <>
          <DonateCard sx={s.ask} />
          <DonateNudge path={`/biz/${b.id}`} />
          <Section title={m.biz_record()} id="record">
            <Facts single rows={[
              ...(address ? [[m.biz_address(), address] as [string, string]] : []),
              ...(b.what ? [[food ? m.biz_cuisine() : m.biz_category(), b.what] as [string, string]] : []),
              ...(b.legal ? [[m.biz_legal(), b.legal] as [string, string]] : []),
              ...(b.bbl ? [[m.biz_lot(), <a key="l" href={localHref(`/b/${b.bbl}`)} {...stylex.props(ps.a)}>{formatBbl(b.bbl)}</a>] as [string, ReactNode]] : []),
              [food ? m.biz_id_food() : m.biz_id_dcwp(), idCell] as [string, ReactNode],
            ]} />
          </Section>
          {v.same.length ? (
            <Section title={food ? m.biz_same_dcwp() : m.biz_same_dohmh()} id="same" caption={m.biz_same_cap()}>
              <LinkList rows={v.same.map((x) => ({
                href: `/biz/${x.id}`, label: businessTitle(x.name), sub: x.what ?? undefined,
                value: x.complaints ? m.biz_n_complaints({ count: x.complaints, n: count(x.complaints) })
                  : x.licenses ? m.biz_n_licenses({ count: x.licenses, n: count(x.licenses) }) : undefined,
              }))} />
            </Section>
          ) : null}
          {b.bbl ? (
            <Section title={m.biz_building()} id="building">
              <LinkList rows={[{ href: `/b/${b.bbl}`, label: prettyAddress(b.address) ?? formatBbl(b.bbl), sub: m.biz_building_sub() }]} />
            </Section>
          ) : null}
          <Section title={m.biz_sources()} id="sources" caption={food ? m.biz_sources_food({ when }) : m.biz_sources_dcwp({ when })}>
            <LinkList rows={sourceSets(food).map((x) => ({ ...x, value: "↗" }))} />
            <a href={localHref(correctionHref(b.id))} {...stylex.props(ps.a, s.report)}>{m.biz_report_error()}</a>
            <Empty>{m.biz_built({ date: NY_DATE(v.refreshed) })}</Empty>
          </Section>
        </>
      }
    />
  );
}

function FoodLede({ v, g }: { v: BusinessView; g: GradeNow }) {
  const ins = v.b.inspections!, last = ins.find((i) => i[2] != null) ?? ins[0];
  if (!last) return <>{m.biz_food_none()}</>;
  const crit = last[5].filter((c) => v.violations[c]?.[1]).length;
  const closures = ins.filter((i) => isClosure(v.actions[i[4]])).length;
  const n = last[5].length;
  const cited = { n: count(n), violations: m.biz_w_violations({ count: n }), critical: crit ? m.biz_w_critical({ count: crit, n: count(crit) }) : "" };
  const latest = last[2] != null
    ? n ? m.biz_latest_scored_cited.parts({ date: day(last[0]), score: String(last[2]), points: m.biz_w_points({ count: last[2] }), band: scoreBand(last[2]), ...cited })
      : m.biz_latest_scored_clean.parts({ date: day(last[0]), score: String(last[2]), points: m.biz_w_points({ count: last[2] }), band: scoreBand(last[2]) })
    : n ? m.biz_latest_unscored_cited.parts({ date: day(last[0]), ...cited })
      : m.biz_latest_unscored_clean.parts({ date: day(last[0]) });
  return (
    <>
      {g.closed ? <>{g.reopened ? <Rich message={m.biz_food_reopened} inputs={{ date: day(g.closed), reopened: day(g.reopened) }} tags={bt} /> : <Rich message={m.biz_food_closed} inputs={{ date: day(g.closed) }} tags={bt} />} </> : null}
      {g.letter ? <><Rich message={m.biz_food_grade} inputs={{ letter: g.letter, date: day(g.graded!) }} tags={bt} /> </> : g.pending ? <>{m.biz_food_pending()} </> : null}
      <Rich parts={latest} tags={bt} />
      {g.ungraded ? <> {g.ungraded.initial && g.ungraded.score >= 14 ? m.biz_food_ungraded_initial() : m.biz_food_ungraded()}{g.letter ? <> <Rich message={m.biz_food_ungraded_keep} inputs={{ letter: g.letter }} tags={bt} /></> : null}</> : null}
      {closures > (g.closed ? 1 : 0) ? <> {m.biz_closures({ count: closures, n: count(closures) })}</> : null}
    </>
  );
}

function FoodMain({ v, g }: { v: BusinessView; g: GradeNow }) {
  const [all, setAll] = useState(false);
  const ins = v.b.inspections!, scored = ins.filter((i) => i[2] != null);
  const cited = ins.reduce((n, i) => n + i[5].length, 0);
  const crit = ins.reduce((n, i) => n + i[5].filter((c) => v.violations[c]?.[1]).length, 0);
  const shut = !!g.closed && !g.reopened;
  const gradeSub = shut ? day(g.closed!) : g.graded ? day(g.graded) : g.ungraded?.initial && g.ungraded.score >= 14 ? m.biz_reinsp_pending() : null;
  const flags = flagsOf(ins, v.actions, (c) => v.violations[c]?.[1] ?? criticalOf(c));
  const stats: { k: string; v: string; sub?: string | null; bad?: boolean; grade?: boolean }[] = [
    { k: m.biz_grade(), v: shut ? m.biz_closed_k() : (g.letter ?? (g.pending ? m.biz_pending() : m.biz_grade_none())), sub: gradeSub, bad: shut || g.letter === "C", grade: true },
    { k: m.biz_latest_score(), v: String(scored[0]?.[2] ?? "–"), sub: scored[0] ? (g.ungraded ? `${day(scored[0][0])} · ${m.biz_not_graded()}` : day(scored[0][0])) : null, bad: (scored[0]?.[2] ?? 0) >= 28 },
    { k: m.biz_inspections(), v: count(ins.length) },
    { k: m.biz_violations(), v: count(cited) },
    { k: m.biz_critical(), v: count(crit), bad: crit > 0 },
  ];
  return (
    <>
      {flags.length ? <Flags flags={flags} v={v} /> : null}
      <dl {...stylex.props(s.stats)}>
        {stats.map((st) => (
          <div key={st.k} {...stylex.props(s.stat)}>
            <dt {...stylex.props(s.statK)}>{st.k}</dt>
            <dd {...stylex.props(s.statN, st.grade && s.grade, st.bad && s.bad)}>{st.v}</dd>
            {st.sub ? <dd {...stylex.props(s.statSub)}>{st.sub}</dd> : null}
          </div>
        ))}
      </dl>
      <div {...stylex.props(s.scale)}>
        <div {...stylex.props(s.scaleHead)}>
          <span {...stylex.props(s.statK)}>{m.biz_scale_k()}</span>
          <a href={localHref("/restaurant-grades")} {...stylex.props(ps.a, s.sm)}>{m.biz_grades_how()} →</a>
        </div>
        <ScoreScale score={scored[0]?.[2]} />
        <p {...stylex.props(s.cap)}>{m.biz_scale_cap()}</p>
      </div>
      <Section title={m.biz_inspections()} id="inspections" aside={m.biz_since({ n: count(ins.length), date: ins.length ? day(ins[ins.length - 1]![0]) : "–" })} caption={m.biz_insp_cap()}>
        {ins.length ? (
          <ol {...stylex.props(s.list)}>
            {(all ? ins : ins.slice(0, SHOWN)).map((i) => {
              const a = v.actions[i[4]] ?? "";
              return (
                <li key={`${i[0]}-${i[1]}`} {...stylex.props(s.insp)}>
                  <div {...stylex.props(s.inspHead)}>
                    <span {...stylex.props(s.date)}>{day(i[0])}</span>
                    <span {...stylex.props(s.inspType)}>{inspectionWords(i[1])}</span>
                    <span {...stylex.props(s.inspScore, (i[2] ?? 0) >= 28 && s.bad)}>{i[2] != null ? m.biz_pts({ score: String(i[2]) }) : ""}{i[3] ? ` · ${i[3]}` : ""}</span>
                  </div>
                  {isClosure(a) || /re-?opened/i.test(a) ? <p {...stylex.props(s.action, isClosure(a) && s.bad)}>{a}</p> : null}
                  {i[5].length ? (
                    <ul {...stylex.props(s.viol)}>
                      {i[5].map((c) => {
                        const x = v.violations[c], tier = tierOf(c, !!x?.[1]), plain = plainOf(c, getLocale() === "es"), share = SHARE[c], serious = tier === "hazard" || tier === "critical";
                        return (
                          <li key={c} {...stylex.props(s.vRow)}>
                            <a href={localHref(`/restaurant-grades#${c}`)} {...stylex.props(ps.a, s.code, serious && s.bad)}>{c}</a>
                            <span {...stylex.props(s.vBody)}>
                              {plain ? <span {...stylex.props(s.plain)}>{plain}</span> : null}
                              <span {...stylex.props(s.dim)}>
                                <span {...stylex.props(serious ? s.bad : s.tierQuiet)}>{TIER[tier]()}</span>{" · "}{GROUP[groupOf(c)]()}{" · "}
                                {uncommonSerious(c, tier)
                                  ? <span {...stylex.props(s.bad)}>{share ? m.biz_share_uncommon({ pct: pctOf(share) }) : m.biz_share_rare_serious({ pct: pctOf(1) })}</span>
                                  : share ? m.biz_share({ pct: pctOf(share) }) : m.biz_share_rare()}
                              </span>
                              <span {...stylex.props(plain ? s.dim : s.plain)}>{x?.[0] ?? m.biz_viol_unpublished()}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : <Empty>{m.biz_no_inspections()}</Empty>}
        {ins.length > SHOWN ? <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>{all ? m.biz_fewer() : m.biz_all({ n: count(ins.length) })}</button> : null}
      </Section>
    </>
  );
}

function Flags({ flags, v }: { flags: Flag[]; v: BusinessView }) {
  const es = getLocale() === "es";
  const what = (c: string) => plainOf(c, es) ?? v.violations[c]?.[0] ?? c;
  const code = (c: string) => <a href={localHref(`/restaurant-grades#${c}`)} {...stylex.props(ps.a, s.code, s.bad)}>{c}</a>;
  const share = (c: string) => (SHARE[c] ? m.biz_share({ pct: pctOf(SHARE[c]) }) : m.biz_share_rare_serious({ pct: pctOf(1) }));
  return (
    <section {...stylex.props(s.flags)} aria-labelledby="flags-h">
      <h2 id="flags-h" {...stylex.props(s.flagsH)}>{m.biz_flags_h()}</h2>
      <ul {...stylex.props(s.flagList)}>
        {flags.map((f) => (
          <li key={`${f.kind}-${"code" in f ? f.code : f.date}`} {...stylex.props(s.flag)}>
            {f.kind === "closed" ? <span>{f.reopened ? m.biz_flag_closed_reopened({ date: day(f.date), reopened: day(f.reopened) }) : m.biz_flag_closed({ date: day(f.date) })}</span>
              : f.kind === "score" ? <span>{m.biz_flag_score({ score: String(f.score), date: day(f.date) })}</span>
              : f.kind === "code" ? <span>{code(f.code)} {what(f.code)}<span {...stylex.props(s.flagMeta)}> · {day(f.date)} · {share(f.code)}</span></span>
              : <span>{code(f.code)} {what(f.code)}<span {...stylex.props(s.flagMeta)}> · {m.biz_flag_repeat({ count: f.n, n: count(f.n), since: day(f.since) })}</span></span>}
          </li>
        ))}
      </ul>
      <p {...stylex.props(s.flagsCap)}>{m.biz_flags_cap()}</p>
    </section>
  );
}

function DcwpLede({ v }: { v: BusinessView }) {
  const b = v.b, lic = b.licenses ?? [], active = lic.filter((l) => /active/i.test(l[2])), comp = b.complaints ?? [], insp = b.dcwp_inspections ?? [];
  const viol = insp.filter((i) => /violation/i.test(i[2]) && !/no violation/i.test(i[2]));
  const more = lic.length > active.length ? m.biz_dcwp_lic_more({ n: count(lic.length - active.length) }) : "";
  const since = insp.length ? day(insp[insp.length - 1]![0]) : "";
  return (
    <>
      {lic.length ? <><Rich message={m.biz_dcwp_lic} inputs={{ count: active.length, n: count(active.length), more }} tags={bt} /> </> : <>{m.biz_dcwp_no_lic()} </>}
      {insp.length ? <>{viol.length ? <Rich message={m.biz_dcwp_insp} inputs={{ count: insp.length, n: count(insp.length), date: since, v: count(viol.length) }} tags={bt} /> : <Rich message={m.biz_dcwp_insp_clean} inputs={{ count: insp.length, n: count(insp.length), date: since }} tags={bt} />} </> : null}
      {comp.length ? <Rich message={m.biz_dcwp_comp} inputs={{ count: comp.length, n: count(comp.length), date: day(comp[0]![0]) }} tags={bt} /> : <>{m.biz_dcwp_no_comp()}</>}
    </>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number | null)[][] }) {
  return (
    <div {...stylex.props(s.tableWrap)}>
      <table {...stylex.props(s.table)}>
        <thead><tr>{head.map((h) => <th key={h} scope="col" {...stylex.props(s.th)}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j} {...stylex.props(s.td, j === 0 && s.date)}>{c ?? "–"}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function DcwpMain({ v }: { v: BusinessView }) {
  const b = v.b, money = (n: number | null) => (n ? `$${n.toLocaleString(intlLocale())}` : null);
  return (
    <>
      <Section title={m.biz_licenses()} id="licenses" aside={b.licenses?.length ? count(b.licenses.length) : undefined}>
        {b.licenses?.length ? <Table head={[m.biz_h_issued(), m.biz_category(), m.biz_h_status(), m.biz_h_expires(), m.biz_h_number()]} rows={b.licenses.map((l) => [l[3] ? day(l[3]) : null, l[1], l[2], l[4] ? day(l[4]) : null, l[0]])} /> : <Empty>{m.biz_no_license()}</Empty>}
      </Section>
      <Section title={m.biz_dcwp_inspections()} id="dcwp-inspections" aside={b.dcwp_inspections?.length ? count(b.dcwp_inspections.length) : undefined} caption={m.biz_dcwp_insp_cap()}>
        {b.dcwp_inspections?.length ? <Table head={[m.biz_h_date(), m.biz_h_inspection(), m.biz_h_result()]} rows={b.dcwp_inspections.map((i) => [day(i[0]), i[1], i[2]])} /> : <Empty>{m.biz_no_insp6()}</Empty>}
      </Section>
      <Section title={m.biz_complaints()} id="complaints" aside={b.complaints?.length ? count(b.complaints.length) : undefined} caption={m.biz_comp_cap()}>
        {b.complaints?.length ? <Table head={[m.biz_h_filed(), m.biz_h_about(), m.biz_h_complaint(), m.biz_h_result(), m.biz_h_refund()]} rows={b.complaints.map((c) => [day(c[0]), c[1], c[2], c[3], money(c[4])])} /> : <Empty>{m.biz_dcwp_no_comp()}</Empty>}
      </Section>
    </>
  );
}

const s = stylex.create({
  ask: { marginTop: 0, marginInline: 0, marginBottom: space.s6 },
  stats: { display: "grid", gridTemplateColumns: { default: "repeat(5, minmax(0,1fr))", [media.phone]: "repeat(3, minmax(0,1fr))" }, gap: "6px", margin: 0, marginTop: "20px" },
  stat: { backgroundColor: color.well, borderRadius: shape.radiusMd, boxShadow: depth.card, paddingBlock: "10px", paddingInline: "12px", minWidth: 0 },
  statK: { fontSize: t.sm, color: color.fg3 },
  statN: { margin: 0, marginTop: "4px", fontSize: t.xl, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums" },
  statSub: { margin: 0, marginTop: space.s1, fontSize: t.sm, color: color.fg3 },
  grade: { fontWeight: t.w600 },
  bad: { color: color.danger },
  list: { listStyle: "none", margin: 0, padding: 0 },
  insp: { paddingBlock: "10px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  inspHead: { display: "flex", gap: "16px", alignItems: "baseline", flexWrap: "wrap" },
  date: { color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", minWidth: "96px" },
  inspType: { color: color.fg2, flex: 1, minWidth: 0 },
  inspScore: { color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  action: { margin: 0, marginTop: "4px", fontSize: t.sm, color: color.fg2 },
  viol: { listStyle: "none", margin: 0, marginTop: "6px", padding: 0, display: "grid", gap: "4px" },
  vRow: { display: "grid", gridTemplateColumns: "40px minmax(0,1fr)", gap: "8px", fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  code: { color: color.fg3, fontVariantNumeric: "tabular-nums" },
  tierQuiet: { color: color.fg2 },
  flags: { marginTop: space.s5, paddingBlock: space.s3, paddingInline: space.s4, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, backgroundColor: color.panel },
  flagsH: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.danger },
  flagList: { listStyle: "none", margin: 0, marginTop: space.s2, padding: 0, display: "grid", gap: space.s1, fontSize: t.md, color: color.fg, lineHeight: t.lh },
  flag: { minWidth: 0 },
  flagMeta: { color: color.fg3, fontSize: t.sm },
  flagsCap: { margin: 0, marginTop: space.s2, fontSize: t.sm, color: color.fg3 },
  vBody: { display: "grid", gap: space.s0, minWidth: 0 },
  plain: { color: color.fg },
  dim: { color: color.fg3 },
  scale: { marginTop: space.s4, display: "grid", gap: space.s2 },
  scaleHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s3 },
  cap: { margin: 0, fontSize: t.sm, color: color.fg3 },
  sm: { fontSize: t.sm },
  report: { display: "inline-block", marginTop: space.s2, fontSize: t.sm },
  more: { marginTop: "12px", borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg2, fontSize: t.sm, cursor: "pointer", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  tableWrap: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.sm },
  th: { textAlign: "left", fontWeight: t.w400, color: color.fg3, paddingBlock: "6px", paddingInline: "0 12px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule },
  td: { paddingBlock: "7px", paddingInline: "0 12px", color: color.fg2, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, verticalAlign: "top" },
});
