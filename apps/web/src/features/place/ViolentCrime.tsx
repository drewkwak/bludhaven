// "Is violent crime at an all-time low?", "violent crime in NYC by year": murder, rape, robbery and
// felony assault citywide, as NYPD publishes them (lib/violentCrime). This year to date against the
// same weeks of last year, each crime's own direction (they don't move together: murders are near
// their fewest on file while felony assaults are at their most), and every full year since 2000.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { railScale } from "../../lib/rail";
import { intlLocale } from "../../lib/i18n";
import { signedPct } from "../../lib/num";
import { CRIMES, FIRST, LAST, projected, total, YEARS, YTD, type Crime } from "../../lib/violentCrime";
import { Answer, Rail, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

const COLS = "minmax(0,1fr) 112px";
const SPLIT = "minmax(0,1fr) repeat(3, 76px)";
/** Each crime's last full year is also set against the last year before 2020. */
const BEFORE = YEARS.find((y) => y.year === 2019) ?? FIRST;

const CRIME_NAME: Record<Crime, () => string> = {
  murder: msg.vc_murder,
  rape: msg.vc_rape,
  robbery: msg.vc_robbery,
  assault: msg.vc_assault,
};

const pct = (a: number, b: number) => signedPct((a / b - 1) * 100);
/** "Nov 29, 2026" in the page's language. */
const dateOf = (iso: string) =>
  new Intl.DateTimeFormat(intlLocale(), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

export function ViolentCrime({ ask }: { ask?: (q: string) => void }) {
  const now = total(YTD.now);
  const proj = projected();
  const date = dateOf(YTD.through);
  return (
    <Answer
      label={msg.vc_label()}
      kick={msg.vc_kick()}
      headline={msg.vc_headline({
        now: count(now),
        year: String(YTD.year),
        date,
        pc: pct(now, total(YTD.last)),
        prev: String(YTD.year - 1),
      })}
      lede={
        proj !== undefined
          ? msg.vc_lede_pace({ year: String(YTD.year), proj: count(Math.round(proj / 100) * 100) })
          : msg.vc_lede()
      }
      note={
        <>
          {msg.vc_note()}{" "}
          <a
            href="https://www.nyc.gov/assets/nypd/downloads/pdf/analysis_and_planning/historical-crime-data/seven-major-felony-offenses-2000-2025.pdf"
            target="_blank"
            rel="noopener"
            {...stylex.props(s.link)}
          >
            {msg.vc_source_years()}
          </a>
          {" · "}
          <a
            href="https://www.nyc.gov/assets/nypd/downloads/pdf/crime_statistics/cs-en-us-city.pdf"
            target="_blank"
            rel="noopener"
            {...stylex.props(s.link)}
          >
            {msg.vc_source_week({ date })}
          </a>
        </>
      }
      next={
        ask
          ? [
              { label: msg.vc_next_murders(), go: () => ask("where did the murders happen") },
              { label: msg.vc_next_shootings(), go: () => ask("shootings in NYC this year vs last year") },
            ]
          : undefined
      }
    >
      <BySplit />
      <ByYear />
    </Answer>
  );
}

/** Each crime: this year to date against last, and its last full year against 2019 and 2000. */
function BySplit() {
  return (
    <>
      <div {...stylex.props(s.head)} style={{ gridTemplateColumns: SPLIT }}>
        <span {...stylex.props(s.hcol)}>{msg.vc_col_crime()}</span>
        <span {...stylex.props(s.hcol, s.val)}>{msg.vc_col_ytd({ year: String(YTD.year) })}</span>
        <span {...stylex.props(s.hcol, s.val)}>{msg.vc_col_vs({ a: String(LAST.year), b: String(BEFORE.year) })}</span>
        <span {...stylex.props(s.hcol, s.val)}>{msg.vc_col_vs({ a: String(LAST.year), b: String(FIRST.year) })}</span>
      </div>
      <ul {...stylex.props(s.rows)}>
        {CRIMES.map((c) => (
          <li key={c} {...stylex.props(s.row)} style={{ gridTemplateColumns: SPLIT }}>
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name)}>{CRIME_NAME[c]()}</span>
              <span {...stylex.props(s.sub)}>{msg.vc_crime_sub({ n: count(LAST.c[c]), year: String(LAST.year) })}</span>
            </span>
            <span
              {...stylex.props(s.val)}
              title={msg.vc_ytd_title({ now: count(YTD.now[c]), last: count(YTD.last[c]), prev: String(YTD.year - 1) })}
            >
              {pct(YTD.now[c], YTD.last[c])}
            </span>
            <span {...stylex.props(s.val)}>{pct(LAST.c[c], BEFORE.c[c])}</span>
            <span {...stylex.props(s.val)}>{pct(LAST.c[c], FIRST.c[c])}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Every full year, newest first, the four crimes summed on a rail and listed beneath. */
function ByYear() {
  const scale = railScale(YEARS.map((y) => total(y.c)));
  return (
    <>
      <p {...stylex.props(s.kick)}>{msg.vc_years_head()}</p>
      <ol {...stylex.props(s.rows)}>
        {[...YEARS].reverse().map((y) => (
          <li key={y.year} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
            <span {...stylex.props(s.who)}>
              <span {...stylex.props(s.name, y.year === LAST.year && s.strong)}>{y.year}</span>
              <span {...stylex.props(s.sub)}>
                {msg.vc_year_sub({
                  m: count(y.c.murder),
                  r: count(y.c.rape),
                  b: count(y.c.robbery),
                  a: count(y.c.assault),
                })}
              </span>
            </span>
            <span {...stylex.props(s.cell)}>
              <span {...stylex.props(s.val, y.year === LAST.year && s.strong)}>{count(total(y.c))}</span>
              <Rail
                scale={scale}
                value={total(y.c)}
                strong={y.year === LAST.year}
                title={msg.vc_rail({ n: count(total(y.c)), year: String(y.year) })}
              />
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
