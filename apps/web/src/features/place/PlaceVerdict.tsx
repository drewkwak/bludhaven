// "Is Bushwick safe?" (QA-48): the call in plain words first ("Less safe than most of the city"),
// with its reasons against the typical neighborhood per resident; then each measure, here and in the
// typical neighborhood, with where the place falls among the others (lib/placeVerdict), and the map
// of the first. A place with no fair rate per resident (a park, an airport, a business district) says
// why, not that it has no records.
import { listNames, sharedName } from "../../lib/ntaName";
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import { useAnswerMap } from "../../lib/answerPaint";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { ntaCounts, ntaRates } from "../../lib/placeFacts";
import {
  countStanding,
  noRate,
  readCount,
  placeCall,
  placeReasons,
  MEASURE_TOPIC,
  measureTopic,
  PLACE_TOPICS,
  readMeasure,
  standing,
  versusCity,
  type MeasureRead,
} from "../../lib/placeVerdict";
import { loadAcs } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

const COLS = "minmax(0,1fr) 64px 64px";
const st = stylex.create({ end: { textAlign: "end" } });
const rate = (v: number) =>
  v === 0 ? "0" : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US");
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** A time of day or week asked of a judgment ("is Bushwick safe at night"). */
/** A year asked of a judgment ("last year", "in 2023"): it reads the latest full year, and says which. */
const YEARS = /\b(?:last|this|past|previous) year\b|\b(?:19|20)\d\d\b|\byears? ago\b/i;
const HOURS = /\b(night|nights|nighttime|after dark|late|evening|overnight|morning|daytime|during the day|weekends?|rush hour)\b/i;

export function PlaceVerdict({
  topic,
  ids,
  boot,
  places,
  nav,
  ask,
  name: named,
  q,
}: {
  topic: string;
  /** The question as asked: a time of day asked of crime, which is counted for all hours, is said so. */
  q?: string;
  ids: string[];
  /** A name for many neighborhoods together (a borough), shown in place of their joined names. */
  name?: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  // A measure asked "is this common" about is named by its own category label ("heat/hot water").
  const label = useAsync(async () => {
    if (!topic.startsWith(MEASURE_TOPIC)) return undefined;
    const [ds, cat] = topic.slice(MEASURE_TOPIC.length).split(".");
    const m = await loadManifest(boot.root, boot.datasets, ds!).catch(() => undefined);
    const cats = (m?.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories;
    return cats?.find((c) => c.key === cat)?.label;
  }, [topic]).data;
  const t = PLACE_TOPICS[topic] ?? (topic.startsWith(MEASURE_TOPIC) ? measureTopic(topic, label) : PLACE_TOPICS.safety!);
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const reads = await Promise.all(
      t.measures.map(async (m) => {
        const r = await ntaRates(boot, acs, places, { ...m, per: "residents" }).catch(() => null);
        if (!r) return null;
        const rows = r.rows;
        const read = readMeasure(m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.words, rows, ids);
        return read ? { read, period: r.period, rows } : null;
      }),
    );
    const ok = reads.filter((x): x is NonNullable<typeof x> => !!x);
    // No fair rate per resident here (a business district): the counts, against every neighborhood's.
    const counts = ok.length
      ? []
      : (
          await Promise.all(
            t.measures.map(async (m) => {
              const c = await ntaCounts(boot, places, m).catch(() => null);
              const r = c ? readCount(m.cat ? `${m.dataset}.${m.cat}` : m.dataset, m.words, c.by, ids) : undefined;
              return r ? { ...r, period: c!.period, by: c!.by } : undefined;
            }),
          )
        ).filter((x): x is NonNullable<typeof x> => !!x);
    return { ms: ok.map((x) => x.read), period: ok[0]?.period ?? counts[0]?.period, first: ok[0], acs, counts };
  }, [topic, ids.join("+"), label]).data;
  const ns = ids.map((k) => places?.nta[k]?.[0] ?? k);
  // Parts of one place go by its name ("Astoria", QA-262); unrelated ones read as a list that takes
  // "have" ("A, B and C have"), not "A and B and C has" (QA-227).
  const shared = sharedName(ns);
  const many = !named && !shared;
  const name = named ?? shared ?? listNames(ns);
  // The parts, named once in the small print, when the name stands for more than one (QA-262).
  const parts = !named && shared && ns.length > 1 && ns.some((n) => n !== shared && !/^\S+ \((West|East|North|South|Central)\)$/.test(n)) ? msg.pl2_pv_parts({ name: shared, list: listNames(ns) }) : "";
  const call = d ? placeCall(d.ms) : undefined;
  const first = d?.first;
  // The map: the first measure per 1,000 residents in every neighborhood, so the place sits among them.
  useAnswerMap(
    first
      ? {
          kind: "areas",
          level: "nta",
          values: Object.fromEntries(first.rows.map((r) => [r.id, r.v])),
          title: msg.pl2_pv_map_title({ words: cap(first.read.words) }),
          unit: msg.pl2_pv_map_unit({ period: String(first.period) }),
          high: msg.pl2_more(),
          low: msg.pl2_fewer(),
        }
      : d?.counts[0]
        ? {
            // No fair rate here (a business district): the count in every neighborhood, as the answer reads it.
            kind: "areas",
            level: "nta",
            values: Object.fromEntries(d.counts[0].by),
            title: cap(d.counts[0].words),
            unit: msg.pl2_pv_map_unit_count({ period: String(d.period) }),
            high: msg.pl2_more(),
            low: msg.pl2_fewer(),
          }
        : null,
    [first, d],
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
  const goCount = (key: string) =>
    nav(
      {
        layers: [key.split(".")[0] as LayerId, "boro"],
        ...(ids.length > 1 ? { focus: `nta:${ids.join("+")}`, sel: [] } : { sel: [`nta:${ids[0]}`] }),
        level: "nta",
        cat: key.split(".")[1],
        query: undefined,
        steps: [],
      },
      { push: true },
    );
  return (
    <Answer
      label={t.label}
      kick={msg.pl2_pv_kick({ name, by: d && !d.ms.length && d.counts.length ? "count" : "person", dated: d?.period ? "yes" : "no", period: String(d?.period ?? "") })}
      headline={
        call && d ? (
          msg.pl2_pv_headline({ call: t.calls[call], name, many: many ? "yes" : "no", reasons: placeReasons(d.ms) })
        ) : d?.counts[0] ? (
          (ids.length > 1 ? msg.pl2_pv_avg : msg.pl2_pv_had)({ name, n: count(d.counts[0].n), words: d.counts[0].words, period: String(d.period), standing: countStanding(d.counts[0]) })
        ) : (
          `${t.label.replace(/^Is it/, `Is ${name}`)}?`
        )
      }
      lede={
        d === undefined
          ? msg.pl2_pv_reading()
          : d === null
            ? msg.pl2_pv_unpublished()
            : !d.ms.length
              ? [noRate(name, ids, d.acs), ...(d.counts.length ? [msg.pl2_pv_counts()] : [])].join(" ")
              : [
                  ...(q && YEARS.test(q) && d.period ? [msg.pl2_pv_latest_year({ period: String(d.period) })] : []),
                  ...(t.key === "safety" && q && HOURS.test(q) ? [msg.pl2_pv_hours()] : []),
                  ...(t.caveat ? [t.caveat] : []),
                  msg.pl2_pv_method({ name }),
                ].join(" ")
      }
      note={
        d?.ms.length
          ? [msg.pl2_pv_note(), ...(t.key === "safety" ? [msg.pl2_pv_walk()] : []), t.sources, ...(parts ? [parts] : [])].join(" ")
          : parts || undefined
      }
      next={
        ask
          ? [
              ...t.more(name).map(([label, q]) => ({ label, go: () => ask(q) })),
              ...(named || t.more(name).some(([, q]) => q === `everything about ${name}`)
                ? []
                : [{ label: msg.pl2_everything_about({ name }), go: () => ask(`everything about ${name}`) }]),
            ]
          : undefined
      }
    >
      {d?.ms.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
            <span />
            <span {...stylex.props(s.hcol, st.end)}>{ids.length > 1 ? msg.pl2_pv_each_avg() : msg.pl2_here()}</span>
            <span {...stylex.props(s.hcol, st.end)}>{msg.pl2_typical()}</span>
          </div>
          <ol {...stylex.props(s.rows)} aria-label={msg.pl2_pv_rows()}>
            {d.ms.map((m) => (
              <Row key={m.key} m={m} go={go} />
            ))}
          </ol>
        </>
      ) : d?.counts.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
            <span />
            <span {...stylex.props(s.hcol, st.end)}>{ids.length > 1 ? msg.pl2_pv_each_avg() : msg.pl2_here()}</span>
            <span {...stylex.props(s.hcol, st.end)}>{msg.pl2_typical()}</span>
          </div>
          <ol {...stylex.props(s.rows)} aria-label={msg.pl2_pv_count_rows()}>
            {d.counts.map((c) => (
              <li key={c.key}>
                <button type="button" onClick={() => goCount(c.key)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name)}>{cap(c.words)}</span>
                    <span {...stylex.props(s.sub)}>{countStanding(c)}</span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val)}>{count(c.n)}</span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val)}>{count(c.typical)}</span>
                  </span>
                </button>
              </li>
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
            {msg.pl2_pv_row({ n: count(m.n), versus: versusCity(m), standing: standing(m) })}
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
