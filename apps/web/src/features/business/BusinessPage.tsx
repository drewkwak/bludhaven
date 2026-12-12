// /biz/{id}: one business, as the city's records describe it (ADR 0024). A restaurant shows its
// letter grade and every inspection in DOHMH's window, each with the violations cited in DOHMH's
// words; a DCWP business shows its licenses, inspections and consumer complaints. Both link to the
// building page, where the lot's 311 complaints, violations and owner are.
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useState } from "react";
import { count } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { DossierPage, Empty, Facts, LinkList, Section, pageStyles as ps } from "../dossier/Page";
import { NY_DATE, prettyAddress } from "../dossier/format";
import { businessTitle } from "../../lib/businessSearch";
import { cityRecord, sourceSets } from "./records";
import type { BusinessView } from "./types";
import { flagsOf, gradeNow, inspectionWords, isClosure, scoreBand, type Flag, type GradeNow } from "./words";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { Rich } from "../../lib/rich";
import { criticalOf, groupOf, plainOf, SHARE, tierOf, uncommonSerious, type Group, type Tier } from "../../lib/foodRules";
import { ScoreScale } from "./ScoreScale";
import { KindIcon } from "../search/KindIcon";
import { DonateCard, DonateNudge } from "../money/Ask";
import { m } from "../../paraglide/messages.js";
import type { Ask } from "../stories/related";

// Loaded beside the page rather than in its first bundle: it carries every story's card.
const RelatedStories = lazy(() => import("../stories/RelatedStories").then((x) => ({ default: x.RelatedStories })));

const SHOWN = 12;

/** Where a reader reports a wrong or out-of-date record on this page. */
const correctionHref = (id: string) => `/suggest?kind=correction&page=${encodeURIComponent(`/biz/${id}`)}`;

const GROUP: Record<Group, () => string> = {
  temp: m.biz_g_temp,
  source: m.biz_g_source,
  pests: m.biz_g_pests,
  contam: m.biz_g_contam,
  hygiene: m.biz_g_hygiene,
  cleaning: m.biz_g_cleaning,
  upkeep: m.biz_g_upkeep,
  training: m.biz_g_training,
  signs: m.biz_g_signs,
};
const TIER: Record<Tier, () => string> = {
  hazard: m.biz_tier_hazard,
  critical: m.biz_tier_critical,
  general: m.biz_tier_general,
  unscored: m.biz_tier_unscored,
};
const pctOf = (n: number) => new Intl.NumberFormat(intlLocale(), { style: "percent" }).format(n / 100);
const day = (d: string) => NY_DATE(`${d}T12:00:00Z`);

/** What this page asks of the related stories. */
const bizAsk = (v: BusinessView): Ask => ({
  kind: "biz",
  id: v.b.id,
  boro: v.b.boro,
  codes: v.b.inspections ? v.b.inspections.map((i) => i[5]) : null,
});

export function BusinessPage({ v }: { v: BusinessView }) {
  const b = v.b;
  const food = !!b.inspections;
  const title = businessTitle(b.name);
  const address = [prettyAddress(b.address), b.boro, b.zip].filter(Boolean).join(", ");
  const g = food ? gradeNow(b.inspections!, v.actions) : null;
  const record = cityRecord(b);
  const idCell = record ? (
    <a href={localHref(record.href)} target="_blank" rel="noreferrer" {...stylex.props(ps.a)}>
      {b.id}
    </a>
  ) : (
    b.id
  );
  const latest = Object.values(v.as_of).sort().slice(-1)[0];
  const when = latest ? m.biz_on({ date: day(latest) }) : m.biz_recently();

  return (
    <DossierPage
      trail={[{ href: "/", label: m.biz_crumb_city() }, { label: m.biz_crumb() }, { label: title }]}
      kind={food ? m.biz_kind_food() : m.biz_kind_other()}
      title={title}
      where={
        <>
          {address || m.biz_no_address()}
          {b.what ? <span {...stylex.props(ps.dim)}> · {b.what}</span> : null}
        </>
      }
      near={b.bbl ? <BuildingLink bbl={b.bbl} address={b.address} /> : null}
      lede={food ? <FoodLede v={v} g={g!} /> : <DcwpLede v={v} />}
      actions={
        <>
          {b.lon != null && b.lat != null ? (
            <a href={localHref(`/?z=17/${b.lat}/${b.lon}`)} {...stylex.props(ps.action)}>
              {m.biz_show_map()}
            </a>
          ) : null}
          {record ? (
            <a href={localHref(record.href)} target="_blank" rel="noreferrer" {...stylex.props(ps.action)}>
              {record.label}
            </a>
          ) : null}
        </>
      }
      main={food ? <FoodMain v={v} g={g!} /> : <DcwpMain v={v} />}
      side={
        <>
          <DonateCard sx={s.ask} />
          <DonateNudge path={`/biz/${b.id}`} />
          <Suspense fallback={null}><RelatedStories ask={bizAsk(v)} frame={(title, list) => <Section title={title} id="stories">{list}</Section>} /></Suspense>
          <Section title={m.biz_record()} id="record">
            <Facts
              single
              rows={[
                ...(address ? [[m.biz_address(), address] as [string, string]] : []),
                ...(b.what ? [[food ? m.biz_cuisine() : m.biz_category(), b.what] as [string, string]] : []),
                ...(b.legal ? [[m.biz_legal(), b.legal] as [string, string]] : []),
                ...(b.bbl
                  ? [
                      [
                        m.biz_lot(),
                        <a key="l" href={localHref(`/b/${b.bbl}`)} {...stylex.props(ps.a)}>
                          {formatBbl(b.bbl)}
                        </a>,
                      ] as [string, React.ReactNode],
                    ]
                  : []),
                [
                  food ? m.biz_id_food() : m.biz_id_dcwp(),
                  idCell,
                ] as [string, React.ReactNode],
              ]}
            />
          </Section>
          {v.same.length ? (
            <Section
              title={food ? m.biz_same_dcwp() : m.biz_same_dohmh()}
              id="same"
              caption={m.biz_same_cap()}
            >
              <LinkList
                rows={v.same.map((s) => ({
                  href: `/biz/${s.id}`,
                  label: businessTitle(s.name),
                  sub: s.what ?? undefined,
                  value: s.complaints
                    ? m.biz_n_complaints({ count: s.complaints, n: count(s.complaints) })
                    : s.licenses
                      ? m.biz_n_licenses({ count: s.licenses, n: count(s.licenses) })
                      : undefined,
                }))}
              />
            </Section>
          ) : null}
          <Section
            title={m.biz_sources()}
            id="sources"
            caption={food ? m.biz_sources_food({ when }) : m.biz_sources_dcwp({ when })}
          >
            <LinkList rows={sourceSets(food).map((r) => ({ ...r, value: "↗" }))} />
            <a href={localHref(correctionHref(b.id))} {...stylex.props(s.report)}>
              {m.biz_report_error()}
            </a>
            <Empty>{m.biz_built({ date: NY_DATE(v.refreshed) })}</Empty>
          </Section>
        </>
      }
    />
  );
}

/**
 * The building the business is in, right under its address: people who searched a landmark's name
 * ("Barclays Center") and landed on a business inside it often wanted the building. A card the width
 * of a phone's screen, so it is the first thing a thumb finds, not a link at the end of the lede.
 */
function BuildingLink({ bbl, address }: { bbl: string; address: string | null | undefined }) {
  return (
    <a href={localHref(`/b/${bbl}`)} {...stylex.props(s.bld)}>
      <KindIcon kind="address" />
      <span {...stylex.props(s.bldText)}>
        <span {...stylex.props(s.bldName)}>{m.biz_open_building()}</span>
        <span {...stylex.props(s.bldSub)}>
          {prettyAddress(address) ?? formatBbl(bbl)} · {m.biz_building_sub()}
        </span>
      </span>
      <span aria-hidden="true" {...stylex.props(s.bldGo)}>→</span>
    </a>
  );
}

function FoodLede({ v, g }: { v: BusinessView; g: GradeNow }) {
  const ins = v.b.inspections!;
  const last = ins.find((i) => i[2] != null) ?? ins[0];
  if (!last) return <>{m.biz_food_none()}</>;
  const crit = last[5].filter((c) => v.violations[c]?.[1]).length;
  const closures = ins.filter((i) => isClosure(v.actions[i[4]])).length;
  const bt = { b: (c: React.ReactNode) => <b {...stylex.props(ps.b)}>{c}</b> };
  const n = last[5].length;
  const cited = { n: count(n), violations: m.biz_w_violations({ count: n }), critical: crit ? m.biz_w_critical({ count: crit, n: count(crit) }) : "" };
  const latest =
    last[2] != null
      ? n
        ? m.biz_latest_scored_cited.parts({ date: day(last[0]), score: String(last[2]), points: m.biz_w_points({ count: last[2] }), band: scoreBand(last[2]), ...cited })
        : m.biz_latest_scored_clean.parts({ date: day(last[0]), score: String(last[2]), points: m.biz_w_points({ count: last[2] }), band: scoreBand(last[2]) })
      : n
        ? m.biz_latest_unscored_cited.parts({ date: day(last[0]), ...cited })
        : m.biz_latest_unscored_clean.parts({ date: day(last[0]) });
  return (
    <>
      {g.closed ? (
        <>
          {g.reopened ? <Rich message={m.biz_food_reopened} inputs={{ date: day(g.closed), reopened: day(g.reopened) }} tags={bt} /> : <Rich message={m.biz_food_closed} inputs={{ date: day(g.closed) }} tags={bt} />}{" "}
        </>
      ) : null}
      {g.letter ? (
        <>
          <Rich message={m.biz_food_grade} inputs={{ letter: g.letter, date: day(g.graded!) }} tags={bt} />{" "}
        </>
      ) : g.pending ? (
        <>{m.biz_food_pending()} </>
      ) : null}
      <Rich parts={latest} tags={bt} />
      {g.ungraded ? (
        <>
          {" "}
          {g.ungraded.initial && g.ungraded.score >= 14 ? m.biz_food_ungraded_initial() : m.biz_food_ungraded()}
          {g.letter ? (
            <>
              {" "}
              <Rich message={m.biz_food_ungraded_keep} inputs={{ letter: g.letter }} tags={bt} />
            </>
          ) : null}
        </>
      ) : null}
      {closures > (g.closed ? 1 : 0) ? <> {m.biz_closures({ count: closures, n: count(closures) })}</> : null}
    </>
  );
}

function FoodMain({ v, g }: { v: BusinessView; g: GradeNow }) {
  const [all, setAll] = useState(false);
  const ins = v.b.inspections!;
  const scored = ins.filter((i) => i[2] != null);
  const cited = ins.reduce((n, i) => n + i[5].length, 0);
  const crit = ins.reduce((n, i) => n + i[5].filter((c) => v.violations[c]?.[1]).length, 0);
  const shown = all ? ins : ins.slice(0, SHOWN);
  // Closed and not yet reopened outranks any letter; otherwise the tile dates the grade it shows.
  const shut = !!g.closed && !g.reopened;
  const gradeSub = shut
    ? day(g.closed!)
    : g.graded
      ? day(g.graded)
      : g.ungraded?.initial && g.ungraded.score >= 14
        ? m.biz_reinsp_pending()
        : null;
  const flags = flagsOf(ins, v.actions, (c) => v.violations[c]?.[1] ?? criticalOf(c));
  return (
    <>
      {flags.length ? <Flags flags={flags} v={v} /> : null}
      <dl {...stylex.props(s.stats)}>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>{m.biz_grade()}</dt>
          <dd {...stylex.props(s.statN, s.grade, (shut || g.letter === "C") && s.bad)}>
            {shut ? m.biz_closed_k() : (g.letter ?? (g.pending ? m.biz_pending() : m.biz_grade_none()))}
          </dd>
          {gradeSub ? <dd {...stylex.props(s.statSub)}>{gradeSub}</dd> : null}
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>{m.biz_latest_score()}</dt>
          <dd {...stylex.props(s.statN, (scored[0]?.[2] ?? 0) >= 28 && s.bad)}>{scored[0]?.[2] ?? "–"}</dd>
          {scored[0] ? (
            <dd {...stylex.props(s.statSub)}>
              {g.ungraded ? `${day(scored[0][0])} · ${m.biz_not_graded()}` : day(scored[0][0])}
            </dd>
          ) : null}
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>{m.biz_inspections()}</dt>
          <dd {...stylex.props(s.statN)}>{count(ins.length)}</dd>
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>{m.biz_violations()}</dt>
          <dd {...stylex.props(s.statN)}>{count(cited)}</dd>
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>{m.biz_critical()}</dt>
          <dd {...stylex.props(s.statN, crit > 0 && s.bad)}>{count(crit)}</dd>
        </div>
      </dl>
      <div {...stylex.props(s.scale)}>
        <div {...stylex.props(s.scaleHead)}>
          <span {...stylex.props(s.statK)}>{m.biz_scale_k()}</span>
          <a href={localHref("/restaurant-grades")} {...stylex.props(s.how)}>
            {m.biz_grades_how()} →
          </a>
        </div>
        <ScoreScale score={scored[0]?.[2]} />
        <p {...stylex.props(s.scaleCap)}>{m.biz_scale_cap()}</p>
      </div>
      <Section
        title={m.biz_inspections()}
        id="inspections"
        aside={m.biz_since({ n: count(ins.length), date: ins.length ? day(ins[ins.length - 1]![0]) : "–" })}
        caption={m.biz_insp_cap()}
      >
        {ins.length ? (
          <ol {...stylex.props(s.list)}>
            {shown.map((i) => {
              const a = v.actions[i[4]] ?? "";
              return (
                <li key={`${i[0]}-${i[1]}`} {...stylex.props(s.insp)}>
                  <div {...stylex.props(s.inspHead)}>
                    <span {...stylex.props(s.date)}>{day(i[0])}</span>
                    <span {...stylex.props(s.inspType)}>{inspectionWords(i[1])}</span>
                    <span {...stylex.props(s.inspScore, (i[2] ?? 0) >= 28 && s.bad)}>
                      {i[2] != null ? m.biz_pts({ score: String(i[2]) }) : ""}
                      {i[3] ? ` · ${i[3]}` : ""}
                    </span>
                  </div>
                  {isClosure(a) || /re-?opened/i.test(a) ? (
                    <p {...stylex.props(s.action, isClosure(a) && s.bad)}>{a}</p>
                  ) : null}
                  {i[5].length ? (
                    <ul {...stylex.props(s.viol)}>
                      {i[5].map((c) => {
                        const x = v.violations[c];
                        const tier = tierOf(c, !!x?.[1]);
                        const plain = plainOf(c, getLocale());
                        const share = SHARE[c];
                        const serious = tier === "hazard" || tier === "critical";
                        return (
                          <li key={c} {...stylex.props(s.vRow)}>
                            <a
                              href={localHref(`/restaurant-grades#${c}`)}
                              {...stylex.props(s.code, serious && s.bad)}
                            >
                              {c}
                            </a>
                            <span {...stylex.props(s.vBody)}>
                              {plain ? <span {...stylex.props(s.plain)}>{plain}</span> : null}
                              <span {...stylex.props(s.meta)}>
                                <span {...stylex.props(serious ? s.crit : s.tierQuiet)}>{TIER[tier]()}</span>
                                {" · "}
                                {GROUP[groupOf(c)]()}
                                {" · "}
                                {uncommonSerious(c, tier) ? (
                                  <span {...stylex.props(s.crit)}>
                                    {share
                                      ? m.biz_share_uncommon({ pct: pctOf(share) })
                                      : m.biz_share_rare_serious({ pct: pctOf(1) })}
                                  </span>
                                ) : share ? (
                                  m.biz_share({ pct: pctOf(share) })
                                ) : (
                                  m.biz_share_rare()
                                )}
                              </span>
                              <span {...stylex.props(plain ? s.dohmh : s.plain)}>{x?.[0] ?? m.biz_viol_unpublished()}</span>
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
        ) : (
          <Empty>{m.biz_no_inspections()}</Empty>
        )}
        {ins.length > SHOWN ? (
          <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>
            {all ? m.biz_fewer() : m.biz_all({ n: count(ins.length) })}
          </button>
        ) : null}
      </Section>
    </>
  );
}

/** The serious findings, first: each the city's finding with its date, the code linked to the guide. */
function Flags({ flags, v }: { flags: Flag[]; v: BusinessView }) {
  const l = getLocale();
  const what = (c: string) => plainOf(c, l) ?? v.violations[c]?.[0] ?? c;
  const code = (c: string) => (
    <a href={localHref(`/restaurant-grades#${c}`)} {...stylex.props(s.flagCode)}>
      {c}
    </a>
  );
  const share = (c: string) =>
    SHARE[c] ? m.biz_share({ pct: pctOf(SHARE[c]) }) : m.biz_share_rare_serious({ pct: pctOf(1) });
  return (
    <section {...stylex.props(s.flags)} aria-labelledby="flags-h">
      <h2 id="flags-h" {...stylex.props(s.flagsH)}>
        {m.biz_flags_h()}
      </h2>
      <ul {...stylex.props(s.flagList)}>
        {flags.map((f) => (
          <li key={`${f.kind}-${"code" in f ? f.code : f.date}`} {...stylex.props(s.flag)}>
            {f.kind === "closed" ? (
              <span>
                {f.reopened
                  ? m.biz_flag_closed_reopened({ date: day(f.date), reopened: day(f.reopened) })
                  : m.biz_flag_closed({ date: day(f.date) })}
              </span>
            ) : f.kind === "score" ? (
              <span>{m.biz_flag_score({ score: String(f.score), date: day(f.date) })}</span>
            ) : f.kind === "code" ? (
              <span>
                {code(f.code)} {what(f.code)}
                <span {...stylex.props(s.flagMeta)}>
                  {" · "}
                  {day(f.date)} · {share(f.code)}
                </span>
              </span>
            ) : (
              <span>
                {code(f.code)} {what(f.code)}
                <span {...stylex.props(s.flagMeta)}>
                  {" · "}
                  {m.biz_flag_repeat({ count: f.n, n: count(f.n), since: day(f.since) })}
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
      <p {...stylex.props(s.flagsCap)}>{m.biz_flags_cap()}</p>
    </section>
  );
}

function DcwpLede({ v }: { v: BusinessView }) {
  const b = v.b;
  const lic = b.licenses ?? [];
  const active = lic.filter((l) => /active/i.test(l[2]));
  const comp = b.complaints ?? [];
  const insp = b.dcwp_inspections ?? [];
  const viol = insp.filter((i) => /violation/i.test(i[2]) && !/no violation/i.test(i[2]));
  const bt = { b: (c: React.ReactNode) => <b {...stylex.props(ps.b)}>{c}</b> };
  const more = lic.length > active.length ? m.biz_dcwp_lic_more({ n: count(lic.length - active.length) }) : "";
  const since = insp.length ? day(insp[insp.length - 1]![0]) : "";
  return (
    <>
      {lic.length ? (
        <>
          <Rich message={m.biz_dcwp_lic} inputs={{ count: active.length, n: count(active.length), more }} tags={bt} />{" "}
        </>
      ) : (
        <>{m.biz_dcwp_no_lic()} </>
      )}
      {insp.length ? (
        <>
          {viol.length ? (
            <Rich message={m.biz_dcwp_insp} inputs={{ count: insp.length, n: count(insp.length), date: since, v: count(viol.length) }} tags={bt} />
          ) : (
            <Rich message={m.biz_dcwp_insp_clean} inputs={{ count: insp.length, n: count(insp.length), date: since }} tags={bt} />
          )}{" "}
        </>
      ) : null}
      {comp.length ? (
        <Rich message={m.biz_dcwp_comp} inputs={{ count: comp.length, n: count(comp.length), date: day(comp[0]![0]) }} tags={bt} />
      ) : (
        <>{m.biz_dcwp_no_comp()}</>
      )}
    </>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number | null)[][] }) {
  return (
    <div {...stylex.props(s.tableWrap)}>
      <table {...stylex.props(s.table)}>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" {...stylex.props(s.th)}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} {...stylex.props(s.td, j === 0 && s.date)}>
                  {c ?? "–"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DcwpMain({ v }: { v: BusinessView }) {
  const b = v.b;
  const money = (n: number | null) => (n ? `$${n.toLocaleString(intlLocale())}` : null);
  return (
    <>
      <Section title={m.biz_licenses()} id="licenses" aside={b.licenses?.length ? count(b.licenses.length) : undefined}>
        {b.licenses?.length ? (
          <Table
            head={[m.biz_h_issued(), m.biz_category(), m.biz_h_status(), m.biz_h_expires(), m.biz_h_number()]}
            rows={b.licenses.map((l) => [l[3] ? day(l[3]) : null, l[1], l[2], l[4] ? day(l[4]) : null, l[0]])}
          />
        ) : (
          <Empty>{m.biz_no_license()}</Empty>
        )}
      </Section>
      <Section
        title={m.biz_dcwp_inspections()}
        id="dcwp-inspections"
        aside={b.dcwp_inspections?.length ? count(b.dcwp_inspections.length) : undefined}
        caption={m.biz_dcwp_insp_cap()}
      >
        {b.dcwp_inspections?.length ? (
          <Table
            head={[m.biz_h_date(), m.biz_h_inspection(), m.biz_h_result()]}
            rows={b.dcwp_inspections.map((i) => [day(i[0]), i[1], i[2]])}
          />
        ) : (
          <Empty>{m.biz_no_insp6()}</Empty>
        )}
      </Section>
      <Section
        title={m.biz_complaints()}
        id="complaints"
        aside={b.complaints?.length ? count(b.complaints.length) : undefined}
        caption={m.biz_comp_cap()}
      >
        {b.complaints?.length ? (
          <Table
            head={[m.biz_h_filed(), m.biz_h_about(), m.biz_h_complaint(), m.biz_h_result(), m.biz_h_refund()]}
            rows={b.complaints.map((c) => [day(c[0]), c[1], c[2], c[3], money(c[4])])}
          />
        ) : (
          <Empty>{m.biz_dcwp_no_comp()}</Empty>
        )}
      </Section>
    </>
  );
}

const s = stylex.create({
  // The building card: icon, what opens and where, an arrow. Full width on a phone; as wide as its
  // words on a wide screen, where the lede beside it would otherwise leave it a long empty bar.
  bld: {
    display: { default: "inline-grid", [media.phone]: "grid" },
    gridTemplateColumns: "auto minmax(0,1fr) auto",
    alignItems: "center",
    columnGap: space.s3,
    marginTop: space.s4,
    minHeight: layout.touch,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    borderRadius: shape.radiusMd,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } },
    boxShadow: depth.lift,
    color: color.fg,
    textDecoration: "none",
    transitionProperty: "background-color, scale",
    transitionDuration: motion.press,
    transitionTimingFunction: motion.easeOut,
    scale: { default: null, ":active:not(:focus-visible)": motion.pressScale },
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
    outlineOffset: shape.focusOffset,
  },
  bldText: { display: "flex", flexDirection: "column", rowGap: space.s0, minWidth: 0 },
  bldName: { fontSize: t.md, fontWeight: t.w600 },
  bldSub: { fontSize: t.sm, color: color.fg2, overflowWrap: "break-word" },
  bldGo: { fontSize: t.md, color: color.fg2 },
  // The side column has its own inset and starts with the card, so no outer margin.
  ask: { marginTop: 0, marginInline: 0, marginBottom: space.s6 },
  stats: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(5, minmax(0,1fr))", [media.phone]: "repeat(3, minmax(0,1fr))" },
    // Separate cards with a gap, not cells on a hairline grid: an empty last cell then leaves no
    // block of background, and every card keeps its own corners on every browser.
    gap: "6px",
    margin: 0,
    marginTop: "20px",
  },
  stat: { backgroundColor: color.well, borderRadius: shape.radiusMd, boxShadow: depth.card, paddingBlock: "10px", paddingInline: "12px", minWidth: 0 },
  statK: { fontSize: t.sm, color: color.fg3 },
  statN: {
    margin: 0,
    marginTop: "4px",
    fontSize: t.xl,
    fontWeight: t.w500,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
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
  vRow: {
    display: "grid",
    gridTemplateColumns: "40px minmax(0,1fr)",
    gap: "8px",
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: t.lh,
  },
  code: {
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    fontVariantNumeric: "tabular-nums",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    
  },
  crit: { color: color.danger },
  tierQuiet: { color: color.fg2 },
  flags: {
    marginTop: space.s5,
    paddingBlock: space.s3,
    paddingInline: space.s4,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule,
    backgroundColor: color.panel,
  },
  flagsH: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.danger },
  flagList: { listStyle: "none", margin: 0, marginTop: space.s2, padding: 0, display: "grid", gap: space.s1, fontSize: t.md, color: color.fg, lineHeight: t.lh },
  flag: { minWidth: 0 },
  flagCode: {
    color: color.danger,
    fontVariantNumeric: "tabular-nums",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
  },
  flagMeta: { color: color.fg3, fontSize: t.sm },
  flagsCap: { margin: 0, marginTop: space.s2, fontSize: t.sm, color: color.fg3 },
  vBody: { display: "grid", gap: space.s0, minWidth: 0 },
  plain: { color: color.fg },
  meta: { color: color.fg3 },
  dohmh: { color: color.fg3 },
  scale: { marginTop: space.s4, display: "grid", gap: space.s2 },
  scaleHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: space.s3 },
  scaleCap: { margin: 0, fontSize: t.sm, color: color.fg3 },
  how: {
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    
  },
  report: {
    display: "inline-block",
    marginTop: space.s2,
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    
  },
  more: {
    marginTop: "12px",
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  tableWrap: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.sm },
  th: {
    textAlign: "left",
    fontWeight: t.w400,
    color: color.fg3,
    paddingBlock: "6px",
    paddingInline: "0 12px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
  td: {
    paddingBlock: "7px",
    paddingInline: "0 12px",
    color: color.fg2,
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    verticalAlign: "top",
  },
});
