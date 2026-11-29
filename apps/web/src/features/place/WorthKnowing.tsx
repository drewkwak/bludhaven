// Worth knowing (ADR 0018, ADR 0015 "Worth knowing"): after whatever was asked, up to three things
// about the place nobody asked for, from its nightly standouts file. It shows even when it cuts
// against the answer above it, and shows nothing when nothing clears the bar. Each one opens the
// map of that measure with the place selected, where the records behind the count are.
import { useEffect } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { LayerId, StandoutLevel } from "@bludhaven/schema";
import { findingPath } from "@bludhaven/schema/finding";
import type { Boot } from "../../lib/boot";
import { useAsync } from "../../lib/data";
import { loadStandouts, loadTopStandouts, measureWords, shownOf, standoutFacts, standoutSentence } from "../../lib/standouts";
import type { Places } from "../../lib/data";
import { Answer, s as a } from "./Answer";
import { Spark } from "./Spark";
import { track } from "../analytics/lazy";
import type { Nav } from "../shell/Workspace";

/**
 * `skip` leaves out datasets the view already shows; `lead` is the sentence that ties the block
 * to the answer ("Forest Hills ranks first on what you asked. Also true of it:").
 */
export function WorthKnowing({ level, id, name, boot, nav, skip, lead }: { level: StandoutLevel; id: string; name?: string; boot: Boot; nav: Nav; skip?: ReadonlySet<string>; lead?: string }) {
  const a = useAsync(() => loadStandouts(boot.root, boot.datasets, level, id), [level, id]).data;
  const items = shownOf(a, skip);
  const key = items.map((s) => s.m).join(",");
  useEffect(() => { for (const s of items) track("worth", `shown:${s.m}`); }, [key]);
  if (!items.length) return null;
  const open = (m: string) => {
    track("worth", `open:${m}`);
    const [dataset, cat] = m.split(".");
    nav({ layers: [dataset as LayerId, "boro"], ...(cat ? { cat } : { cat: undefined }), sel: [`${level}:${id}`], level, rank: undefined, steps: [], query: undefined }, { push: true });
  };
  return (
    <aside aria-label={`Worth knowing about ${name ?? "this place"}`} {...stylex.props(s.box)}>
      <p {...stylex.props(s.kick)}>Worth knowing</p>
      {lead ? <p {...stylex.props(s.lead)}>{lead}</p> : null}
      <ul {...stylex.props(s.list)}>
        {items.map((x) => (
          <li key={x.m}>
            <button type="button" onClick={() => open(x.m)} {...stylex.props(s.item)}>
              <span {...stylex.props(s.text)}>{standoutSentence(x, level)}</span>
              <span {...stylex.props(s.facts)}>{standoutFacts(x)}</span>
            </button>
          </li>
        ))}
      </ul>
      {a?.breaks.length ? <p {...stylex.props(s.facts)}>Also found here: {a.breaks[0]!.text}</p> : null}
      <p {...stylex.props(s.note)}>Compared with every {level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "tract"} in its borough, per home, using the Census Bureau's count of housing units (ACS), which runs higher than the tax lot file's count of apartments. Counts are records, not conditions: more inspections can mean more attention.</p>
    </aside>
  );
}

/**
 * "What's the weirdest pattern in the data?" (usefulness Q50): the strongest standouts in the city,
 * one per dataset, each a neighborhood far from the rest of its borough on something, and reliably so.
 */
export function StandoutsTop({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const top = useAsync(() => loadTopStandouts(boot.root, boot.datasets), []).data;
  // The published findings (C10): the top few the findings manifest carries (boot.found), each opening its page.
  const found = boot.found.slice(0, FINDINGS_SHOWN);
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const first = top?.[0];
  const open = (m: string, id: string) => {
    track("worth", `open:${m}`);
    const [dataset, cat] = m.split(".");
    nav({ layers: [dataset as LayerId, "boro"], cat, sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined }, { push: true });
  };
  return (
    <Answer
      label="The strangest patterns in the data"
      kick="Worth knowing · every neighborhood × every measure"
      headline={first ? <>The strangest pattern right now: {name(first.id)} has {first.s.borough === "Bronx" ? "the Bronx" : first.s.borough}'s highest rate of {measureWords(first.s.label)}, {first.s.ratio.toFixed(1)} times the borough's.</> : "The strangest patterns in the data"}
      lede={top === undefined ? "Reading tonight's scan…" : top === null ? "Tonight's scan isn't published yet."
        : "Each night every neighborhood is measured on every count the site publishes, against the rest of its borough. These stood furthest apart, were as far apart the year before, and pass a test for chance across tens of thousands of comparisons. One per dataset."}
      note={top?.length ? "Counts are records, not conditions: a place can stand out because an agency books its records there, or inspects it more. Each one opens the map with the place selected, where the records are." : undefined}
      next={ask && top ? [{ label: "What changed this month", go: () => ask("what changed this month") }, { label: "Biggest findings", go: () => ask("what's new in the data") }] : undefined}
    >
      {top?.length ? (
        <ol {...stylex.props(a.rows)}>
          {top.map((x, i) => (
            <li key={`${x.id}:${x.s.m}`}>
              <button type="button" onClick={() => open(x.s.m, x.id)} {...stylex.props(a.row, a.button)} style={{ gridTemplateColumns: "20px minmax(0,1fr)" }}>
                <span {...stylex.props(a.n)}>{i + 1}</span>
                <span {...stylex.props(a.who)}>
                  <span {...stylex.props(a.name, i === 0 && a.strong)}>{name(x.id)}</span>
                  <span {...stylex.props(s.text)}>{standoutSentence(x.s, "nta")}</span>
                  <span {...stylex.props(a.sub)}>{standoutFacts(x.s)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {found.length ? (
        <>
          <p {...stylex.props(a.kick, s.gap)}>Published findings, strongest first</p>
          <ol {...stylex.props(a.rows)}>
            {found.map((f) => (
              <li key={f.id}>
                <a href={findingPath(f.id)} {...stylex.props(a.row, a.anchor)} style={{ gridTemplateColumns: "minmax(0,1fr) 64px" }}>
                  <span {...stylex.props(a.who)}>
                    <span {...stylex.props(a.name, a.strong)}>{f.place}</span>
                    <span {...stylex.props(s.text)}>{f.text}</span>
                    <span {...stylex.props(s.caveat)}>{f.caveat}</span>
                  </span>
                  <Spark values={f.values} typical={f.typical} />
                </a>
              </li>
            ))}
          </ol>
          <p {...stylex.props(a.note)}><a href="/findings" {...stylex.props(a.link)}>All findings</a>, each with its evidence and what it does not show.</p>
        </>
      ) : null}
    </Answer>
  );
}

/** Published findings shown under the standouts. */
const FINDINGS_SHOWN = 3;

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const s = stylex.create({
  gap: { marginTop: "14px", marginBottom: "4px" },
  box: {
    marginTop: "12px", paddingBlock: "10px", paddingInline: "12px", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, borderRadius: "4px",
    display: "grid", rowGap: "6px", animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut,
  },
  kick: { margin: 0, fontSize: t.sm, color: color.fg3, letterSpacing: "0.04em", textTransform: "uppercase" },
  lead: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  item: {
    display: "grid", rowGap: "2px", inlineSize: "100%", textAlign: "start", font: "inherit", cursor: "pointer", color: color.fg,
    borderWidth: 0, borderTop: `1px solid ${color.rule}`, backgroundColor: { default: "transparent", ":hover": color.raise },
    paddingBlock: "7px", paddingInline: "2px", minHeight: layout.hit, transitionProperty: "background-color", transitionDuration: motion.press,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  text: { fontSize: t.md, color: color.fg, lineHeight: t.lh, textWrap: "pretty" },
  caveat: { fontSize: t.sm, color: color.fg3, lineHeight: t.lh, textWrap: "pretty" },
  facts: { margin: 0, fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  note: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
