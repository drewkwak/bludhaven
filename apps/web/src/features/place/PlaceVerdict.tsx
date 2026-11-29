// "Is Bushwick safe?" (QA-48): the call in plain words first ("Less safe than most of the city"),
// with its reasons against the city per resident; then each measure, here and citywide, with where
// the place falls among every residential neighborhood (lib/placeVerdict), and the map of the first.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import { useAnswerMap } from "../../lib/answerPaint";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import {
  placeCall,
  placeReasons,
  PLACE_TOPICS,
  readMeasure,
  standing,
  versusCity,
  type MeasureRead,
} from "../../lib/placeVerdict";
import { loadAcs, ratesPer } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";

const COLS = "minmax(0,1fr) 64px 64px";
const st = stylex.create({ end: { textAlign: "end" } });
const rate = (v: number) =>
  v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US");
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

export function PlaceVerdict({
  topic,
  ids,
  boot,
  places,
  nav,
  ask,
}: {
  topic: string;
  ids: string[];
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const t = PLACE_TOPICS[topic] ?? PLACE_TOPICS.safety!;
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const reads = await Promise.all(
      t.measures.map(async (m) => {
        const man = await loadManifest(boot.root, boot.datasets, m.dataset);
        if (!man) return null;
        // The latest whole year, so a few months of this year don't read as a quiet place.
        let ef = await eventFrame(man, 9999, m.cat, undefined, "nta");
        if (ef && ef.partial === ef.year && ef.years.includes(ef.year - 1))
          ef = await eventFrame(man, ef.year - 1, m.cat, undefined, "nta");
        if (!ef || ef.level !== "nta" || (m.cat && ef.cat !== m.cat)) return null;
        const rows = ratesPer(
          acs,
          "nta",
          "residents",
          ef.frame.ids.flatMap((id, i) => {
            const v = ef.frame.areas[i]!.value;
            return v == null ? [] : [{ id, v }];
          }),
        );
        const read = readMeasure(m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.words, rows, ids);
        return read ? { read, period: ef.period, rows } : null;
      }),
    );
    const ok = reads.filter((x): x is NonNullable<typeof x> => !!x);
    return { ms: ok.map((x) => x.read), period: ok[0]?.period, first: ok[0] };
  }, [topic, ids.join("+")]).data;
  const ns = ids.map((k) => places?.nta[k]?.[0] ?? k);
  const base = ns[0]!.replace(/\s*\(.*\)$/, "");
  const name = ns.every((n) => n.startsWith(base)) ? base : ns.join(" and ");
  const call = d ? placeCall(d.ms) : undefined;
  const first = d?.first;
  // The map: the first measure per 1,000 residents in every neighborhood, so the place sits among them.
  useAnswerMap(
    first
      ? {
          kind: "areas",
          level: "nta",
          values: Object.fromEntries(first.rows.map((r) => [r.id, r.v])),
          title: `${cap(first.read.words)} per 1,000 residents`,
          unit: `per 1,000 residents, ${first.period}, by neighborhood`,
          high: "more",
          low: "fewer",
        }
      : null,
    [first],
  );
  const go = () =>
    first &&
    nav(
      {
        layers: [first.read.key.split(".")[0] as LayerId, "boro"],
        ...(ids.length > 1 ? { focus: `nta:${ids.join("+")}`, sel: [] } : { sel: [`nta:${ids[0]}`] }),
        level: "nta",
        cat: first.read.key.split(".")[1],
        query: undefined,
        steps: [],
      },
      { push: true },
    );
  return (
    <Answer
      label={t.label}
      kick={`Verdict · ${name} · per resident against the city${d?.period ? ` · ${d.period}` : ""}`}
      headline={
        call && d ? (
          <>
            {t.calls[call]}: {name} has {placeReasons(d.ms)}.
          </>
        ) : (
          `${t.label.replace(/^Is it/, `Is ${name}`)}?`
        )
      }
      lede={
        d === undefined
          ? "Reading the neighborhood's records and the census…"
          : d === null
            ? "Residents per neighborhood (the census set) aren't published yet, so there's no fair comparison with the city."
            : !d.ms.length
              ? `There aren't records for ${name} to compare with the city.`
              : `Each measure is ${name}'s count per 1,000 residents against the whole city's, over the same year. A measure counts against it only when it is at least a quarter above the city's rate and in the city's upper third.`
      }
      note={
        d?.ms.length
          ? `Counts are what was reported, not every incident, and rates are per resident, so places with many visitors and few residents read high. A neighborhood's streets differ block to block; walk it at the hours you'd be there. ${t.sources}`
          : undefined
      }
      next={
        ask
          ? [
              ...t.more(name).map(([label, q]) => ({ label, go: () => ask(q) })),
              { label: `Everything about ${name}`, go: () => ask(`everything about ${name}`) },
            ]
          : undefined
      }
    >
      {d?.ms.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
            <span />
            <span {...stylex.props(s.hcol, st.end)}>Here</span>
            <span {...stylex.props(s.hcol, st.end)}>City</span>
          </div>
          <ol {...stylex.props(s.rows)} aria-label="Per 1,000 residents, here and citywide">
            {d.ms.map((m) => (
              <Row key={m.key} m={m} go={go} />
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}

function Row({ m, go }: { m: MeasureRead; go: () => void }) {
  return (
    <li>
      <button type="button" onClick={go} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
        <span {...stylex.props(s.who)}>
          <span {...stylex.props(s.name, m.side === "worse" && s.strong)}>{cap(m.words)}</span>
          <span {...stylex.props(s.sub)}>
            {count(m.n)} here · {versusCity(m)} · {standing(m)}
          </span>
        </span>
        <span {...stylex.props(s.cell)}>
          <span {...stylex.props(s.val, m.side === "worse" && s.strong)}>{rate(m.rate)}</span>
        </span>
        <span {...stylex.props(s.cell)}>
          <span {...stylex.props(s.val)}>{rate(m.city)}</span>
        </span>
      </button>
    </li>
  );
}
