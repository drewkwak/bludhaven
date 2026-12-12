import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { asOfWords, byProvider, shareWords, speed, techLabel, type EnergyView, type InternetView } from "./utilityWords";
import { Rich } from "../../lib/rich";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const FCC_MAP = "https://broadbandmap.fcc.gov/home", LL84 = "https://data.cityofnewyork.us/d/5zyy-y8am";

export function Utilities({ internet, energy, nycha, homes }: { internet: InternetView | null; energy: EnergyView | null; nycha: boolean; homes: boolean }) {
  if (!homes && !energy) return null;
  const when = asOfWords(internet?.as_of ?? null);
  const link = (href: string) => ({ a: (c: ReactNode) => <a href={localHref(href)} target="_blank" rel="noreferrer" {...stylex.props(s.extA)}>{c}</a> });
  return (
    <section id="utilities" aria-labelledby="utilities-h" {...stylex.props(s.utBox)}>
      <h2 id="utilities-h" {...stylex.props(s.utKick)}>{m.bld_ut_title()}</h2>
      {homes ? (
        <>
          <h3 {...stylex.props(s.utH3)}>{internet?.near ? m.bld_ut_h_nearby() : m.bld_ut_h_block()}</h3>
          {internet && internet.rows.length ? (
            <>
              <p {...stylex.props(s.utLead)}>
                {internet.fiber === "most" ? (internet.near ? m.bld_ut_fiber_most_nearby() : m.bld_ut_fiber_most_block())
                  : internet.fiber === "some" ? `${m.bld_ut_fiber_some()} ${m.bld_ut_fiber_ask()}` : m.bld_ut_fiber_none()}
              </p>
              <ul {...stylex.props(s.plainList)}>
                {byProvider(internet.rows).map((p) => (
                  <li key={p.brand} {...stylex.props(s.utItem)}>
                    <span {...stylex.props(s.utName)}>{p.brand}</span>
                    {p.techs.map((r) => <span key={r.tech} {...stylex.props(s.utD)}>{m.bld_ut_offer({ tech: techLabel(r.tech), down: speed(r.down), up: speed(r.up), share: shareWords(r.pct) })}</span>)}
                  </li>
                ))}
              </ul>
              {internet.fewer ? <p {...stylex.props(s.cap)}>{m.bld_ut_fewer({ count: internet.fewer, n: count(internet.fewer) })}</p> : null}
              <p {...stylex.props(s.cap)}>{when ? m.bld_ut_as_reported_when({ when }) : m.bld_ut_as_reported()} {m.bld_ut_advertised()} <Rich parts={m.bld_ut_check.parts()} tags={link(FCC_MAP)} /></p>
            </>
          ) : <p {...stylex.props(s.utP)}>{m.bld_ut_no_data()} <Rich parts={m.bld_ut_check_none.parts()} tags={link(FCC_MAP)} /></p>}
          {nycha ? <p {...stylex.props(s.utP)}>{m.bld_ut_nycha()} {m.bld_ut_nycha_ask()}</p> : null}
        </>
      ) : null}
      <h3 {...stylex.props(s.utH3)}>{m.bld_ut_energy()}</h3>
      {energy ? (
        <>
          <p {...stylex.props(s.utLead)}>{m.bld_ut_grade_line({ grade: energy.grade, line: energy.line })}</p>
          <p {...stylex.props(s.utP)}>
            {(energy.year ? (energy.shared ? m.bld_ut_report_year_shared : m.bld_ut_report_year) : energy.shared ? m.bld_ut_report_shared : m.bld_ut_report)({ year: energy.year ?? "", score: energy.score, n: energy.shared ?? 0 })}
            {homes ? ` ${m.bld_ut_whole()}` : null}
            {homes && (energy.grade === "C" || energy.grade === "D") ? ` ${m.bld_ut_low()}` : null}
          </p>
        </>
      ) : <p {...stylex.props(s.utP)}>{m.bld_ut_no_grade()}</p>}
      <p {...stylex.props(s.cap)}><Rich parts={m.bld_ut_source.parts()} tags={link(LL84)} /> {m.bld_ut_not_bill()}</p>
    </section>
  );
}

const s = stylex.create({
  plainList: { listStyle: "none", margin: 0, padding: 0 },
  extA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.ice } },
  cap: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  utBox: { marginBlock: space.s4, marginInline: space.s5, paddingBlock: space.s3, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  utKick: { margin: 0, fontSize: t.sm, fontWeight: t.w500, "::first-letter": { textTransform: "uppercase" }, color: color.fg3 },
  utH3: { marginTop: space.s3, marginBottom: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  utLead: { marginBlock: space.s1, fontSize: t.md, lineHeight: t.lh, color: color.fg, textWrap: "pretty" },
  utP: { marginTop: space.s1, marginBottom: 0, fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  utItem: { display: "flex", flexDirection: "column", paddingBlock: space.s1, borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule, minWidth: 0 },
  utName: { fontSize: t.sm, fontWeight: t.w600, color: color.fg, overflowWrap: "anywhere" },
  utD: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
});
