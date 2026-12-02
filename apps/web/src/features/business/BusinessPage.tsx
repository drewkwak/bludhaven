// /biz/{id}: one business, as the city's records describe it (ADR 0024). A restaurant shows its
// letter grade and every inspection in DOHMH's window, each with the violations cited in DOHMH's
// words; a DCWP business shows its licenses, inspections and consumer complaints. Both link to the
// building page, where the lot's 311 complaints, violations and owner are.
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useState } from "react";
import { count } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { DossierPage, Empty, Facts, LinkList, Section, pageStyles as ps } from "../dossier/Page";
import { NY_DATE, prettyAddress } from "../dossier/format";
import { businessTitle } from "../../lib/businessSearch";
import { cityRecord, sourceSets } from "./records";
import type { BusinessView } from "./types";
import { gradeNow, inspectionWords, isClosure, scoreBand, type GradeNow } from "./words";
import { localHref } from "../../lib/i18n";

const NearestCam = lazy(() => import("../traffic/NearestCam"));

const SHOWN = 12;
const day = (d: string) => NY_DATE(`${d}T12:00:00Z`);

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
  const sources = food
    ? "DOHMH restaurant inspection results"
    : "DCWP issued licenses, inspections and consumer complaints";

  return (
    <DossierPage
      trail={[{ href: "/", label: "New York City" }, { label: "Businesses" }, { label: title }]}
      kind={food ? "Restaurant" : "Business"}
      title={title}
      where={
        <>
          {address || "No address on file"}
          {b.what ? <span {...stylex.props(ps.dim)}> · {b.what}</span> : null}
        </>
      }
      lede={food ? <FoodLede v={v} g={g!} /> : <DcwpLede v={v} />}
      actions={
        <>
          {b.bbl ? (
            <a href={localHref(`/b/${b.bbl}`)} {...stylex.props(ps.action)}>
              Open the building
            </a>
          ) : null}
          {b.lon != null && b.lat != null ? (
            <a href={localHref(`/?z=17/${b.lat}/${b.lon}`)} {...stylex.props(ps.action)}>
              Show on the map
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
          <Section title="Record" id="record">
            <Facts
              single
              rows={[
                ...(address ? [["Address", address] as [string, string]] : []),
                ...(b.what ? [[food ? "Cuisine" : "Category", b.what] as [string, string]] : []),
                ...(b.legal ? [["Legal name", b.legal] as [string, string]] : []),
                ...(b.bbl
                  ? [
                      [
                        "Tax lot",
                        <a key="l" href={localHref(`/b/${b.bbl}`)} {...stylex.props(ps.a)}>
                          {formatBbl(b.bbl)}
                        </a>,
                      ] as [string, React.ReactNode],
                    ]
                  : []),
                [
                  food ? "Health Department ID" : "DCWP business ID",
                  idCell,
                ] as [string, React.ReactNode],
              ]}
            />
          </Section>
          {v.same.length ? (
            <Section
              title={food ? "Also in DCWP's records" : "Also in DOHMH's records"}
              id="same"
              caption="The same name on the same tax lot in the other agency's records."
            >
              <LinkList
                rows={v.same.map((s) => ({
                  href: `/biz/${s.id}`,
                  label: businessTitle(s.name),
                  sub: s.what ?? undefined,
                  value: s.complaints
                    ? `${count(s.complaints)} complaint${s.complaints === 1 ? "" : "s"}`
                    : s.licenses
                      ? `${count(s.licenses)} license${s.licenses === 1 ? "" : "s"}`
                      : undefined,
                }))}
              />
            </Section>
          ) : null}
          {b.bbl ? (
            <Section title="The building" id="building">
              <LinkList
                rows={[
                  {
                    href: `/b/${b.bbl}`,
                    label: prettyAddress(b.address) ?? formatBbl(b.bbl),
                    sub: "311, violations, owner",
                  },
                ]}
              />
            </Section>
          ) : null}
          {b.lon != null && b.lat != null ? <Suspense fallback={null}><NearestCam lon={b.lon} lat={b.lat} within={800} Box={Section} /></Suspense> : null}
          <Section
            title="Sources"
            id="sources"
            caption={
              <>
                From {sources}, updated{" "}
                {Object.values(v.as_of).sort().slice(-1)[0]
                  ? day(Object.values(v.as_of).sort().slice(-1)[0]!)
                  : "recently"}
                .{" "}
                {food
                  ? "DOHMH publishes about three years of each restaurant's inspections."
                  : "Inspections and complaints from the last six years."}{" "}
                Records can lag the agency's own systems by a few days.
              </>
            }
          >
            <LinkList rows={sourceSets(food).map((r) => ({ ...r, value: "↗" }))} />
            <Empty>Built {NY_DATE(v.refreshed)}.</Empty>
          </Section>
        </>
      }
    />
  );
}

function FoodLede({ v, g }: { v: BusinessView; g: GradeNow }) {
  const ins = v.b.inspections!;
  const last = ins.find((i) => i[2] != null) ?? ins[0];
  if (!last) return <>The Health Department lists this restaurant but has not inspected it yet.</>;
  const crit = last[5].filter((c) => v.violations[c]?.[1]).length;
  const closures = ins.filter((i) => isClosure(v.actions[i[4]])).length;
  return (
    <>
      {g.closed ? (
        <>
          Closed by the Health Department on <b {...stylex.props(ps.b)}>{day(g.closed)}</b>
          {g.reopened ? <>, and reopened on {day(g.reopened)}</> : null}.{" "}
        </>
      ) : null}
      {g.letter ? (
        <>
          Its posted grade is <b {...stylex.props(ps.b)}>{g.letter}</b>, from {day(g.graded!)}.{" "}
        </>
      ) : g.pending ? (
        <>Its grade is pending. </>
      ) : null}
      The latest inspection, on <b {...stylex.props(ps.b)}>{day(last[0])}</b>,{" "}
      {last[2] != null ? (
        <>
          scored <b {...stylex.props(ps.b)}>{last[2]}</b> {last[2] === 1 ? "point" : "points"} ({scoreBand(last[2])})
        </>
      ) : (
        "had no score"
      )}
      {last[5].length ? (
        <>
          {" "}
          and cited <b {...stylex.props(ps.b)}>{last[5].length}</b> {last[5].length === 1 ? "violation" : "violations"}
          {crit ? <>, {crit} critical</> : null}
        </>
      ) : (
        <> with no violations cited</>
      )}
      .{closures > (g.closed ? 1 : 0) ? <> It has been closed {closures} times in the last three years.</> : null}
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
  return (
    <>
      <dl {...stylex.props(s.stats)}>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>Grade</dt>
          <dd {...stylex.props(s.statN, s.grade, g.letter === "C" && s.bad)}>
            {g.letter ?? (g.pending ? "Pending" : "None")}
          </dd>
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>Latest score</dt>
          <dd {...stylex.props(s.statN, (scored[0]?.[2] ?? 0) >= 28 && s.bad)}>{scored[0]?.[2] ?? "–"}</dd>
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>Inspections</dt>
          <dd {...stylex.props(s.statN)}>{count(ins.length)}</dd>
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>Violations</dt>
          <dd {...stylex.props(s.statN)}>{count(cited)}</dd>
        </div>
        <div {...stylex.props(s.stat)}>
          <dt {...stylex.props(s.statK)}>Critical</dt>
          <dd {...stylex.props(s.statN, crit > 0 && s.bad)}>{count(crit)}</dd>
        </div>
      </dl>
      <Section
        title="Inspections"
        id="inspections"
        aside={`${count(ins.length)} since ${ins.length ? day(ins[ins.length - 1]![0]) : "–"}`}
        caption="Fewer points is better: A 0–13, B 14–27, C 28+. Critical: most likely to make people sick."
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
                      {i[2] != null ? `${i[2]} pts` : ""}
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
                        return (
                          <li key={c} {...stylex.props(s.vRow)}>
                            <span {...stylex.props(s.code, x?.[1] && s.bad)}>{c}</span>
                            <span>
                              {x?.[0] ?? "Violation text not published"}
                              {x?.[1] ? <span {...stylex.props(s.crit)}> Critical</span> : null}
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
          <Empty>No inspections yet.</Empty>
        )}
        {ins.length > SHOWN ? (
          <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>
            {all ? "Show fewer" : `Show all ${count(ins.length)} inspections`}
          </button>
        ) : null}
      </Section>
    </>
  );
}

function DcwpLede({ v }: { v: BusinessView }) {
  const b = v.b;
  const lic = b.licenses ?? [];
  const active = lic.filter((l) => /active/i.test(l[2]));
  const comp = b.complaints ?? [];
  const insp = b.dcwp_inspections ?? [];
  const viol = insp.filter((i) => /violation/i.test(i[2]) && !/no violation/i.test(i[2]));
  return (
    <>
      {lic.length ? (
        <>
          Holds <b {...stylex.props(ps.b)}>{count(active.length)}</b> active DCWP{" "}
          {active.length === 1 ? "license" : "licenses"}
          {lic.length > active.length ? <> ({count(lic.length - active.length)} more not active)</> : null}.{" "}
        </>
      ) : (
        <>Has no DCWP license on file. </>
      )}
      {insp.length ? (
        <>
          DCWP inspected it <b {...stylex.props(ps.b)}>{count(insp.length)}</b> {insp.length === 1 ? "time" : "times"}{" "}
          since {day(insp[insp.length - 1]![0])}
          {viol.length ? (
            <>
              , <b {...stylex.props(ps.b)}>{count(viol.length)}</b> with violations
            </>
          ) : (
            <>, never with a violation</>
          )}
          .{" "}
        </>
      ) : null}
      {comp.length ? (
        <>
          <b {...stylex.props(ps.b)}>{count(comp.length)}</b> consumer {comp.length === 1 ? "complaint" : "complaints"},
          the latest on {day(comp[0]![0])}.
        </>
      ) : (
        <>No consumer complaints in the last six years.</>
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
  const money = (n: number | null) => (n ? `$${n.toLocaleString("en-US")}` : null);
  return (
    <>
      <Section title="Licenses" id="licenses" aside={b.licenses?.length ? count(b.licenses.length) : undefined}>
        {b.licenses?.length ? (
          <Table
            head={["Issued", "Category", "Status", "Expires", "Number"]}
            rows={b.licenses.map((l) => [l[3] ? day(l[3]) : null, l[1], l[2], l[4] ? day(l[4]) : null, l[0]])}
          />
        ) : (
          <Empty>
            No DCWP license. Many businesses don't need one; DCWP still inspects them for prices, refunds and signs.
          </Empty>
        )}
      </Section>
      <Section
        title="DCWP inspections"
        id="dcwp-inspections"
        aside={b.dcwp_inspections?.length ? count(b.dcwp_inspections.length) : undefined}
        caption="Inspectors check prices, scales, receipts, refund policies and required signs."
      >
        {b.dcwp_inspections?.length ? (
          <Table
            head={["Date", "Inspection", "Result"]}
            rows={b.dcwp_inspections.map((i) => [day(i[0]), i[1], i[2]])}
          />
        ) : (
          <Empty>No inspections in the last six years.</Empty>
        )}
      </Section>
      <Section
        title="Consumer complaints"
        id="complaints"
        aside={b.complaints?.length ? count(b.complaints.length) : undefined}
        caption="DCWP complaints and outcomes. A complaint is a claim, not a finding."
      >
        {b.complaints?.length ? (
          <Table
            head={["Filed", "About", "Complaint", "Result", "Refund"]}
            rows={b.complaints.map((c) => [day(c[0]), c[1], c[2], c[3], money(c[4])])}
          />
        ) : (
          <Empty>No consumer complaints in the last six years.</Empty>
        )}
      </Section>
    </>
  );
}

const s = stylex.create({
  stats: {
    display: "grid",
    gridTemplateColumns: { default: "repeat(5, minmax(0,1fr))", [media.phone]: "repeat(3, minmax(0,1fr))" },
    gap: "1px",
    margin: 0,
    marginTop: "20px",
    backgroundColor: color.rule,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule,
  },
  stat: { backgroundColor: color.panel, paddingBlock: "10px", paddingInline: "12px", minWidth: 0 },
  statK: { fontSize: t.sm, color: color.fg3 },
  statN: {
    margin: 0,
    marginTop: "4px",
    fontSize: t.xl,
    fontWeight: t.w500,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
  },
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
  code: { color: color.fg3, fontVariantNumeric: "tabular-nums" },
  crit: { color: color.danger },
  more: {
    marginTop: "12px",
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    ":hover": { color: color.fg },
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
