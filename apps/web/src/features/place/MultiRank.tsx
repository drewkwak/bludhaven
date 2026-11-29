// A rank over several measures (ADR 0015): "safest neighborhoods for families". Each measure is a
// rate per 1,000 residents from its own cube and the ACS set; places are ordered by the mean of their
// percentiles, and every measure stays beside the order on its own rail against every place, so a
// place that is quiet on crime but dangerous on its streets shows both. Clicking a row maps it.
import * as stylex from "@stylexjs/stylex";
import type { LayerId, MeasureRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { multiRank } from "../../lib/multiRank";
import { railScale } from "../../lib/rail";
import { loadAcs, ratesPer } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";

const LABEL: Record<string, string> = {
  "nypd.felony": "Felonies",
  nypd: "Crime complaints",
  shootings: "Shootings",
  collisions: "Crashes",
  "collisions.pedestrians_injured": "Peds hurt",
  "collisions.killed": "Traffic deaths",
  "311x.noise": "Noise complaints",
};
const keyOf = (m: MeasureRef) => (m.cat ? `${m.dataset}.${m.cat}` : m.dataset);
const SHOWN = 12;
const WORD = {
  nta: "neighborhoods",
  tract: "tracts",
  zip: "ZIP codes",
} as const;
const ONE = { nta: "neighborhood", tract: "tract", zip: "ZIP code" } as const;
const list = (xs: string[]) =>
  xs.length < 3
    ? xs.join(" and ")
    : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
const ord = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

export function MultiRank({
  measures,
  dir,
  level,
  boot,
  places,
  nav,
  ask: run,
}: {
  measures: MeasureRef[];
  dir: "low" | "high";
  level: "nta" | "tract" | "zip";
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const acs = await loadAcs(boot);
    if (!acs) return null;
    const series = await Promise.all(
      measures.map(async (m) => {
        const man = await loadManifest(boot.root, boot.datasets, m.dataset);
        const ef = man
          ? await eventFrame(man, 9999, m.cat, undefined, level)
          : undefined;
        if (!ef || ef.level !== level) return null;
        const rows = ef.frame.ids.flatMap((id, i) => {
          const v = ef.frame.areas[i]!.value;
          return v == null ? [] : [{ id, v }];
        });
        return {
          key: keyOf(m),
          label: LABEL[keyOf(m)] ?? ef.catLabel ?? ef.unit,
          period: ef.period,
          rows: ratesPer(acs, level, "residents", rows),
        };
      }),
    );
    const ok = series.filter((x): x is NonNullable<typeof x> => !!x);
    const rows = multiRank(ok, dir);
    const kept = new Set(rows.map((r) => r.id));
    return {
      series: ok,
      rows,
      scales: ok.map((x) =>
        railScale(x.rows.filter((r) => kept.has(r.id)).map((r) => r.v)),
      ),
    };
  }, [measures.map(keyOf).join(","), dir, level]).data;
  const name = (id: string) =>
    (level === "nta"
      ? places?.nta[id]?.[0]
      : level === "zip"
        ? `ZIP ${id}`
        : places?.tract[id]?.[0].replace("Census tract", "Tract")) ?? id;
  const go = (id: string) =>
    d?.series[0] &&
    nav(
      {
        layers: [d.series[0].key.split(".")[0] as LayerId, "boro"],
        sel: [`${level}:${id}`],
        level,
        rank: undefined,
        steps: [],
        cat: d.series[0].key.split(".")[1],
        query: undefined,
      },
      { push: true },
    );
  const safe = dir === "low" ? "safest" : "least safe";
  const ask = (q: string) => () => run(q);
  const top = d?.rows[0];
  const cols = d
    ? `20px minmax(0,1fr) repeat(${d.series.length}, 72px)`
    : undefined;
  const words = d?.series.map((x) => x.label.toLowerCase()) ?? [];
  const headline =
    top && d ? (
      <>
        {name(top.id)} is the {safe} {ONE[level]} per resident on {list(words)}{" "}
        together
        {top.pcts.every((p) => (dir === "low" ? p <= 10 : p >= 90))
          ? `, in the ${dir === "low" ? "lowest" : "highest"} tenth on every one.`
          : "."}
      </>
    ) : undefined;
  return (
    <Answer
      label="Ranked on several measures"
      kick={`Rank · ${measures.length} measures · per 1,000 residents${d?.series[0] ? ` · ${d.series[0].period}` : ""}`}
      headline={
        headline ??
        `${dir === "low" ? "Safest" : "Least safe"} ${WORD[level]}, per resident`
      }
      lede={
        d === undefined
          ? `Reading ${measures.length} datasets and the census…`
          : !d || !d.rows.length
            ? d === null
              ? "Residents per place (the ACS set) aren't published yet, so places can't be ranked per resident."
              : "No place has every measure."
            : `Ordered by the average of each ${ONE[level]}'s percentile on the ${words.length} measures, among ${d.rows.length} ${WORD[level]}. Each rail is every ${ONE[level]} in the city: ticks crowd where most sit, the notch is the median, the mark is this one.`
      }
      note={
        d?.rows.length
          ? `Rates are per resident, so places with many workers or visitors and few residents (Midtown, airports, parks) read high. Counts are reports, not proof of crime or fault. Places under 500 residents are left out.`
          : undefined
      }
      next={
        top
          ? [
              { label: `Map ${name(top.id)}`, go: () => go(top.id) },
              {
                label: dir === "low" ? "Least safe instead" : "Safest instead",
                go: ask(
                  `${dir === "low" ? "least safe" : "safest"} ${WORD[level]}`,
                ),
              },
              {
                label: level === "zip" ? "By neighborhood" : "By ZIP code",
                go: ask(
                  `${safe} ${level === "zip" ? "neighborhoods" : "ZIP codes"}`,
                ),
              },
            ]
          : undefined
      }
    >
      {d?.rows.length ? (
        <>
          <div
            {...stylex.props(s.head)}
            aria-hidden="true"
            style={{ gridTemplateColumns: cols }}
          >
            <span />
            <span />
            {d.series.map((x) => (
              <span key={x.key} {...stylex.props(s.hcol)}>
                {x.label}
              </span>
            ))}
          </div>
          <ol {...stylex.props(s.rows)}>
            {d.rows.slice(0, SHOWN).map((r, i) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => go(r.id)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: cols }}
                >
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>
                      {name(r.id)}
                    </span>
                    <span {...stylex.props(s.sub)}>
                      {ord(r.score)} percentile on average
                    </span>
                  </span>
                  {r.vals.map((v, k) => (
                    <span key={k} {...stylex.props(s.cell)}>
                      <span {...stylex.props(s.val)}>{num(v)}</span>
                      <Rail
                        scale={d.scales[k]!}
                        value={v}
                        strong={i === 0}
                        title={`${d.series[k]!.label}: ${num(v)} per 1,000, higher than ${r.pcts[k]}% of ${WORD[level]}`}
                      />
                    </span>
                  ))}
                </button>
              </li>
            ))}
          </ol>
          {top ? (
            <WorthKnowing
              level={level}
              id={top.id}
              name={name(top.id)}
              boot={boot}
              nav={nav}
              skip={new Set(measures.map(keyOf))}
              lead={`${name(top.id)} ranks first on what you asked. Also true of it:`}
            />
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
