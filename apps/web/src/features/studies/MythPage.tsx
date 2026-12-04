// /s/{slug} for a myth check: the display figure and the answer in a sentence, then each thing people say
// with a plain verdict and the record behind it, the place against every neighborhood, what it means on
// your block (who, what, what to do), how it got this way, how sure, what it does not show, and how.
// Same frame and type as the other studies.
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { Share } from "../findings/Share";
import type { MythStudy, Verdict } from "./myth.server";
import { s, Top } from "./ui";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const VERDICT: Record<Verdict, () => string> = {
  myth: m.side_myth_v_myth,
  "mostly myth": m.side_myth_v_mostly,
  "partly true": m.side_myth_v_partly,
  true: m.side_myth_v_true,
};

const fmt = (v: number, unit: string) => {
  const d = unit === "%" ? (v < 1 ? 1 : 0) : 2;
  const n = new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  return unit === "%" ? `${n}%` : n;
};

export function MythPage({ st }: { st: MythStudy }) {
  return (
    <div {...stylex.props(s.page, part.docPage)}>
      <Top crumb={st.crumb ?? m.side_myth_crumb()} />
      <main {...stylex.props(part.doc, s.wide)}>
        {st.approved ? null : (
          <p role="note" {...stylex.props(s.draft)}>
            {m.side_study_draft()}
          </p>
        )}
        <section {...stylex.props(s.hero)}>
          <div {...stylex.props(s.heroL)}>
            <p {...stylex.props(s.label)}>{st.kicker}</p>
            <p {...stylex.props(s.display)}>{st.figure}</p>
            <p {...stylex.props(s.small2)}>{st.figureNote}</p>
          </div>
          <div {...stylex.props(s.heroR)}>
            <h1 {...stylex.props(s.claim)}>{st.title}</h1>
            <p {...stylex.props(s.lede)}>{st.lede}</p>
            {st.lookup ? (
              <a href={localHref(st.lookup.href)} {...stylex.props(x.see)}>
                {st.lookup.label}
              </a>
            ) : null}
          </div>
        </section>

        <section {...stylex.props(s.split)} aria-labelledby="claims">
          <div {...stylex.props(s.side)}>
            <h2 id="claims" {...stylex.props(s.label)}>
              {m.side_myth_say()}
            </h2>
            <p {...stylex.props(s.body)}>{m.side_myth_say_sub()}</p>
          </div>
          <ol {...stylex.props(s.main8, s.list)}>
            {st.claims.map((c) => (
              <li key={c.claim} {...stylex.props(x.claim)}>
                <div {...stylex.props(x.claimHead)}>
                  <h3 {...stylex.props(s.big)}>“{c.claim}”</h3>
                  <span {...stylex.props(x.verdict, x[tone(c.verdict)])}>{VERDICT[c.verdict]()}</span>
                </div>
                <p {...stylex.props(s.body)}>{c.answer}</p>
                <p {...stylex.props(s.small3)}>{c.evidence}</p>
                {c.see ? (
                  <a href={localHref(c.see.href)} {...stylex.props(x.see)}>
                    {c.see.label}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>{st.measures.title}</h2>
            <p {...stylex.props(s.body)}>{st.measures.body}</p>
          </div>
          <ol {...stylex.props(s.main8, s.list)}>
            <li aria-hidden="true" {...stylex.props(x.measure, x.head)}>
              <span>{st.measures.rowHead ?? m.side_myth_measure()}</span>
              {(st.measures.cols ?? [m.side_myth_here(), m.side_myth_typical(), m.side_myth_rank()]).map((c) => (
                <span key={c} {...stylex.props(s.num)}>
                  {c}
                </span>
              ))}
            </li>
            {st.measures.rows.map((r) => (
              <li key={r.label} {...stylex.props(x.measure)}>
                <span {...stylex.props(x.name)}>
                  {r.label}
                  {r.note ? <span {...stylex.props(x.note)}>{r.note}</span> : null}
                </span>
                <span {...stylex.props(s.num, s.strong)}>{fmt(r.place, r.unit)}</span>
                <span {...stylex.props(s.num, s.dim)}>{fmt(r.typical, r.unit)}</span>
                <span {...stylex.props(s.num, s.dim)}>{r.extra ?? (r.rank && r.of ? m.side_myth_rank_of({ rank: r.rank, of: r.of }) : "—")}</span>
              </li>
            ))}
          </ol>
        </section>

        <section {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>{st.blocks.title}</h2>
            <p {...stylex.props(s.body)}>{st.blocks.body}</p>
          </div>
          <ol {...stylex.props(s.main8, s.list)}>
            {st.blocks.rows.map((b) => (
              <li key={b.where} {...stylex.props(x.block)}>
                <div {...stylex.props(x.claimHead)}>
                  <h3 {...stylex.props(s.big)}>{b.where}</h3>
                  <span {...stylex.props(s.small3)}>{b.share}</span>
                </div>
                <p {...stylex.props(s.body)}>{b.means}</p>
                <p {...stylex.props(s.small2)}>
                  <span {...stylex.props(s.strong)}>{m.side_myth_todo()} </span>
                  {b.todo}
                </p>
                {b.see ? (
                  <a href={localHref(b.see.href)} {...stylex.props(x.see)}>
                    {b.see.label}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        {st.history ? (
          <section {...stylex.props(s.split)}>
            <div {...stylex.props(s.side)}>
              <h2 {...stylex.props(s.label)}>{st.history.title}</h2>
            </div>
            <ol {...stylex.props(s.main8, s.list)}>
              {st.history.rows.map((h) => (
                <li key={h.when} {...stylex.props(x.when)}>
                  <span {...stylex.props(s.dim)}>{h.when}</span>
                  <span>{h.what}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <section {...stylex.props(s.cols)}>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>{m.side_study_sure()}</h2>
            <p {...stylex.props(s.body)}>{st.sure}</p>
          </div>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>{m.side_study_not_shown()}</h2>
            <p {...stylex.props(s.body)}>{st.notShown}</p>
          </div>
          <div {...stylex.props(s.col)}>
            <h2 {...stylex.props(s.label)}>{m.side_study_next()}</h2>
            {st.lookup ? (
              <a href={localHref(st.lookup.href)} {...stylex.props(s.primary)}>
                {st.lookup.label}
              </a>
            ) : null}
            <a href="#method" {...stylex.props(s.primary)}>
              {m.side_study_read_method()}
            </a>
            <Share title={st.title} text={st.lede} />
          </div>
        </section>
        <section id="method" {...stylex.props(s.split)}>
          <div {...stylex.props(s.side)}>
            <h2 {...stylex.props(s.label)}>{m.side_study_method()}</h2>
          </div>
          <div {...stylex.props(s.main8, s.stack)}>
            {st.method.map((p) => (
              <p key={p.slice(0, 24)} {...stylex.props(s.body)}>
                {p}
              </p>
            ))}
            {st.sources.map((d) => (
              <p key={d.name} {...stylex.props(s.small3)}>
                <span {...stylex.props(s.strong)}>{d.name}.</span> {d.note}
              </p>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

const tone = (v: Verdict) => (v === "true" ? "bad" : v === "partly true" ? "mid" : "good");

const x = stylex.create({
  claim: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    paddingBlock: "20px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
  block: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    paddingBlock: "20px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
  },
  claimHead: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "16px",
    flexWrap: "wrap",
  },
  verdict: {
    fontSize: t.xs,
    fontWeight: t.w600,
    "::first-letter": { textTransform: "uppercase" },
    paddingBlock: "4px",
    paddingInline: "8px",
    whiteSpace: "nowrap",
  },
  good: { color: color.better, backgroundColor: color.betterTint },
  mid: { color: color.typical, backgroundColor: color.typicalTint },
  bad: { color: color.worse, backgroundColor: color.worseTint },
  measure: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0,1fr) repeat(3, minmax(72px, max-content))",
      [media.phone]: "minmax(0,1fr) repeat(3, fit-content(22%))",
    },
    gap: { default: "16px", [media.phone]: "8px" },
    alignItems: "center",
    minHeight: "44px",
    paddingBlock: "6px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    fontSize: t.sm,
  },
  head: { color: color.fg3, fontSize: t.xs, minHeight: "28px" },
  name: { overflowWrap: "anywhere" },
  note: { display: "block", color: color.fg3, fontSize: t.xs },
  when: {
    display: "grid",
    gridTemplateColumns: { default: "128px minmax(0,1fr)", [media.phone]: "96px minmax(0,1fr)" },
    gap: "16px",
    paddingBlock: "10px",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    fontSize: t.sm,
    lineHeight: t.lhLede,
  },
  see: { color: color.ice, fontSize: t.sm },
});
