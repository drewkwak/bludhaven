// Internet and energy on a building page (#utilities): who offers home internet on the block and how
// fast, as providers report it to the FCC, and the building's energy grade from its report to the
// city. Plain words, honest about what each source can and can't say. See utilityWords.ts.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { count } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { asOfWords, byProvider, shareWords, speed, techLabel, type EnergyView, type InternetView } from "./utilityWords";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";
import { upperFirst } from "../../lib/titleCase";
import { providerLogo } from "./providerLogos";

/** A provider's logo in the text color, or its name when there is no logo on file. */
function Brand({ name }: { name: string }) {
  const logo = providerLogo(name);
  if (!logo) return <span {...stylex.props(s.brand, s.name)}>{name}</span>;
  const svg = (label: boolean) => (
    <svg
      viewBox={logo.vb}
      role={label ? "img" : undefined}
      aria-label={label ? name : undefined}
      aria-hidden={label ? undefined : true}
      {...stylex.props(logo.kind === "word" ? s.word : s.mark, logo.tall && s.tall)}
    >
      <path d={logo.d} />
    </svg>
  );
  return logo.kind === "word" ? (
    <span {...stylex.props(s.brand)}>{svg(true)}</span>
  ) : (
    <span {...stylex.props(s.brand)}>
      {svg(false)}
      <span {...stylex.props(s.name)}>{name}</span>
    </span>
  );
}

const FCC_MAP = "https://broadbandmap.fcc.gov/home";
const LL84 = "https://data.cityofnewyork.us/d/5zyy-y8am";

export function Utilities({
  internet,
  energy,
  nycha,
  homes,
}: {
  internet: InternetView | null;
  energy: EnergyView | null;
  nycha: boolean;
  /** Does anyone live here? Internet is left out for a lot with no homes. */
  homes: boolean;
}) {
  if (!homes && !energy) return null;
  const when = asOfWords(internet?.as_of ?? null);
  // Bars share one scale: the fastest download on the block fills the track.
  const top = Math.max(1, ...(internet?.rows ?? []).map((r) => r.down));
  const link = (href: string) => ({
    a: (c: ReactNode) => (
      <a href={localHref(href)} target="_blank" rel="noreferrer" {...stylex.props(s.a)}>
        {c}
      </a>
    ),
  });
  return (
    <section id="utilities" aria-labelledby="utilities-h" {...stylex.props(s.box)}>
      <h2 id="utilities-h" {...stylex.props(s.kick)}>
        {m.bld_ut_title()}
      </h2>

      {homes ? (
        <>
          <h3 {...stylex.props(s.h3)}>{internet?.near ? m.bld_ut_h_nearby() : m.bld_ut_h_block()}</h3>
          {internet && internet.rows.length ? (
            <>
              <p {...stylex.props(s.lead)}>
                {internet.fiber === "most"
                  ? internet.near
                    ? m.bld_ut_fiber_most_nearby()
                    : m.bld_ut_fiber_most_block()
                  : internet.fiber === "some"
                    ? `${m.bld_ut_fiber_some()} ${m.bld_ut_fiber_ask()}`
                    : m.bld_ut_fiber_none()}
              </p>
              <ul {...stylex.props(s.list)}>
                {byProvider(internet.rows).map((p) => (
                  <li key={p.brand} {...stylex.props(s.item)}>
                    <Brand name={p.brand} />
                    <div {...stylex.props(s.offers)}>
                      {p.techs.map((r) => (
                        <div key={r.tech} {...stylex.props(s.offer)}>
                          <span {...stylex.props(s.tech)}>{upperFirst(techLabel(r.tech))}</span>
                          <span {...stylex.props(s.share)}>{upperFirst(shareWords(r.pct))}</span>
                          <svg width="100%" height="4" aria-hidden="true" {...stylex.props(s.bar)}>
                            <rect width="100%" height="4" rx="2" {...stylex.props(s.track)} />
                            <rect width={`${Math.max(2, (100 * r.down) / top).toFixed(1)}%`} height="4" rx="2" {...stylex.props(s.fill)} />
                          </svg>
                          <span {...stylex.props(s.speeds)}>
                            {m.bld_ut_speeds({ down: speed(r.down), up: speed(r.up) })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              {internet.fewer ? (
                <p {...stylex.props(s.cap)}>
                  {m.bld_ut_fewer({ count: internet.fewer, n: count(internet.fewer) })}
                </p>
              ) : null}
              <p {...stylex.props(s.cap)}>
                {when ? m.bld_ut_as_reported_when({ when }) : m.bld_ut_as_reported()} {m.bld_ut_advertised()}{" "}
                <Rich parts={m.bld_ut_check.parts()} tags={link(FCC_MAP)} />
              </p>
            </>
          ) : (
            <p {...stylex.props(s.p)}>
              {m.bld_ut_no_data()} <Rich parts={m.bld_ut_check_none.parts()} tags={link(FCC_MAP)} />
            </p>
          )}
          {nycha ? (
            <p {...stylex.props(s.p)}>
              {m.bld_ut_nycha()} {m.bld_ut_nycha_ask()}
            </p>
          ) : null}
        </>
      ) : null}

      <h3 {...stylex.props(s.h3)}>{m.bld_ut_energy()}</h3>
      {energy ? (
        <>
          <p {...stylex.props(s.lead)}>
            {m.bld_ut_grade_line({ grade: energy.grade, line: energy.line })}
          </p>
          <p {...stylex.props(s.p)}>
            {(energy.year ? (energy.shared ? m.bld_ut_report_year_shared : m.bld_ut_report_year) : energy.shared ? m.bld_ut_report_shared : m.bld_ut_report)({
              year: energy.year ?? "",
              score: energy.score,
              n: energy.shared ?? 0,
            })}
            {homes ? ` ${m.bld_ut_whole()}` : null}
            {homes && (energy.grade === "C" || energy.grade === "D") ? ` ${m.bld_ut_low()}` : null}
          </p>
        </>
      ) : (
        <p {...stylex.props(s.p)}>
          {m.bld_ut_no_grade()}
        </p>
      )}
      <p {...stylex.props(s.cap)}>
        <Rich parts={m.bld_ut_source.parts()} tags={link(LL84)} /> {m.bld_ut_not_bill()}
      </p>
    </section>
  );
}

const s = stylex.create({
  box: {
    marginBlock: space.s4,
    marginInline: space.s5,
    paddingBlock: space.s3,
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
  },
  kick: {
    margin: 0,
    fontSize: t.sm,
    fontWeight: t.w500,
    "::first-letter": { textTransform: "uppercase" },
    color: color.fg3,
  },
  h3: { marginTop: space.s3, marginBottom: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  lead: {
    marginTop: space.s1,
    marginBottom: space.s1,
    fontSize: t.md,
    lineHeight: t.lh,
    color: color.fg,
    textWrap: "pretty",
  },
  p: { marginTop: space.s1, marginBottom: 0, fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  list: { listStyle: "none", marginTop: space.s2, marginBottom: 0, padding: 0 },
  // Logo column, then the provider's offers: one block per technology.
  item: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 5.5rem) minmax(0, 1fr)",
    columnGap: space.s4,
    alignItems: "start",
    paddingBlock: space.s2,
    borderBottomWidth: { default: "1px", ":last-child": 0 }, borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
  brand: { display: "flex", alignItems: "center", gap: space.s1, minHeight: "1.25rem", color: color.fg, minWidth: 0 },
  // Wordmarks share a cap height; a mark sits at the name's size.
  word: { display: "block", height: "0.9375rem", width: "auto", maxWidth: "100%", fill: "currentColor", flexShrink: 0 },
  tall: { height: "1.375rem" },
  mark: { display: "block", height: "1rem", width: "auto", fill: "currentColor", flexShrink: 0 },
  name: { fontSize: t.sm, fontWeight: t.w600, color: color.fg, overflowWrap: "anywhere", lineHeight: t.lhTight },
  offers: { display: "flex", flexDirection: "column", gap: space.s2, minWidth: 0 },
  offer: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    columnGap: space.s3,
    rowGap: space.s1,
    alignItems: "center",
  },
  tech: { fontSize: t.sm, fontWeight: t.w600, color: color.fg, lineHeight: t.lhTight },
  share: { fontSize: t.sm, color: color.fg3, lineHeight: t.lhTight, textAlign: "end" },
  // The bar and the speeds take the offer's full width, so every bar on the list shares one length.
  bar: { display: "block", gridColumn: "1 / -1" },
  track: { fill: color.rule },
  fill: { fill: color.fg2 },
  speeds: { gridColumn: "1 / -1", fontSize: t.sm, color: color.fg2, lineHeight: t.lhTight, fontVariantNumeric: "tabular-nums" },
  a: { color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.ice } }, textDecoration: "underline", textDecorationColor: color.rule2 },
  cap: { marginTop: space.s2, marginBottom: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
