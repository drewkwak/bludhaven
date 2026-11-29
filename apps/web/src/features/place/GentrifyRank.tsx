// "Which neighborhoods are gentrifying?" (usefulness Q20): the composite in lib/gentrify, with its
// definition in the answer and every part on its own rail. Rent is each neighborhood's typical tract
// from the ACS 5-year (2006–10 to the latest, in today's dollars); new building is DOB new-building
// jobs filed 2010–19 per 1,000 homes (before DOB NOW split the record); sale prices are the median
// sale in the first two full years on file against the last two.
import * as stylex from "@stylexjs/stylex";
import { NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import {
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
  type Places,
} from "../../lib/data";
import { gentrifying, typicalBy, type GentrifyIn } from "../../lib/gentrify";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr)";
const g = stylex.create({
  parts: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0,1fr))",
    columnGap: "12px",
    marginTop: "4px",
  },
  cap: { textAlign: "start" },
});
const BUILD = [2010, 2019] as const;
const MIN_SALES = 20;
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const pc = (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v)}%`;
const ord = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

const at = (c: Cube, year: number, i: number, scale = 1) => {
  const v = c.years.find((y) => y.year === year)?.value[i];
  return v == null || v === NO_VALUE ? null : v * scale;
};

export function GentrifyRank({
  boot,
  places,
  nav,
  ask,
}: {
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    if (!places) return undefined;
    const [rent, jobs, sales, pluto] = await Promise.all(
      ["rent", "dobbisjobs", "sales", "pluto"].map((x) =>
        loadManifest(boot.root, boot.datasets, x),
      ),
    );
    const re = rent?.cubes["acs5.tract.2020"],
      rp = re?.series["real-all"];
    if (!re || !rp) return null;
    const [tids, rc] = await Promise.all([loadIds(re.ids), loadCube(rp)]);
    const ys = rc.years.map((y) => y.year);
    const y0 = ys.includes(2010) ? 2010 : ys[0]!,
      y1 = ys[ys.length - 1]!;
    const start: { nta: string; v: number }[] = [],
      chg: { nta: string; v: number }[] = [];
    tids.forEach((id, i) => {
      const nta = places.tract[id]?.[1],
        a = at(rc, y0, i),
        b = at(rc, y1, i);
      if (!nta || a == null || b == null || a <= 0) return;
      start.push({ nta, v: a });
      chg.push({ nta, v: (b / a - 1) * 100 });
    });
    const s0 = typicalBy(start),
      ch = typicalBy(chg);
    // New building per 1,000 homes, and the sale-price change, by neighborhood.
    const cube = async (m: typeof jobs, key: string) => {
      const e = m?.cubes[key];
      const p = e && (e.series.nominal ?? Object.values(e.series)[0]);
      return e && p
        ? {
            ids: await loadIds(e.ids),
            c: await loadCube(p),
            scale: e.scale ?? 1,
          }
        : undefined;
    };
    const [nb, homes, price, count] = await Promise.all([
      cube(jobs, "dobbisjobs.nta.2020.new-building"),
      cube(pluto, "pluto.nta.2020.units_res"),
      cube(sales, "sales.nta.2020.median_price"),
      cube(sales, "sales.nta.2020"),
    ]);
    const build = new Map<string, number>(),
      pchg = new Map<string, number>();
    let pYears: [number, number] | undefined;
    if (nb && homes) {
      const hy = homes.c.years[homes.c.years.length - 1]!.year;
      nb.ids.forEach((id, i) => {
        const h = at(homes.c, hy, homes.ids.indexOf(id), homes.scale);
        let n = 0;
        for (let y = BUILD[0]; y <= BUILD[1]; y++)
          n += at(nb.c, y, i, nb.scale) ?? 0;
        if (h && h >= 500) build.set(id, (n * 1000) / h);
      });
    }
    if (price && count) {
      const now = new Date().getFullYear();
      const full = price.c.years.map((y) => y.year).filter((y) => y < now);
      if (full.length >= 4) {
        const a = full.slice(0, 2),
          b = full.slice(-2);
        pYears = [a[0]!, b[1]!];
        price.ids.forEach((id, i) => {
          const ci = count.ids.indexOf(id);
          const mean = (ys2: number[]) => {
            const v = ys2
              .map((y) => at(price.c, y, i, price.scale))
              .filter((x): x is number => x != null);
            return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null;
          };
          const nA = a.reduce(
              (p, y) => p + (at(count.c, y, ci, count.scale) ?? 0),
              0,
            ),
            nB = b.reduce(
              (p, y) => p + (at(count.c, y, ci, count.scale) ?? 0),
              0,
            );
          const pa = mean(a),
            pb = mean(b);
          if (pa && pb && nA >= MIN_SALES && nB >= MIN_SALES)
            pchg.set(id, (pb / pa - 1) * 100);
        });
      }
    }
    const xs: GentrifyIn[] = [...ch].flatMap(([id, rent2]) =>
      s0.has(id) && places.nta[id]
        ? [
            {
              id,
              start: s0.get(id)!,
              rent: rent2,
              build: build.get(id) ?? null,
              price: pchg.get(id) ?? null,
            },
          ]
        : [],
    );
    const out = gentrifying(xs);
    const periods = re.periods ?? {};
    return {
      ...out,
      from: periods[String(y0)] ?? String(y0),
      to: periods[String(y1)] ?? String(y1),
      pYears,
      scales: [
        railScale(xs.map((x) => x.rent)),
        railScale(xs.flatMap((x) => (x.build == null ? [] : [x.build]))),
        railScale(xs.flatMap((x) => (x.price == null ? [] : [x.price]))),
      ],
    };
  }, [!!places]).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) =>
    nav(
      {
        layers: ["rent" as LayerId, "boro"],
        sel: [`nta:${id}`],
        level: "nta",
        lens: "change",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  return (
    <Answer
      label="Gentrifying neighborhoods"
      kick={`Rank · 3 measures · neighborhoods${d ? ` · ${d.from} to ${d.to}` : ""}`}
      headline={
        top && d ? (
          <>
            {name(top.id)} has changed the most of the neighborhoods that
            started out cheaper: rent up {pc(top.rent)} after inflation
            {top.price != null ? `, sale prices ${pc(top.price)}` : ""}
            {top.build != null
              ? `, and ${num(top.build)} new buildings filed per 1,000 homes in ${BUILD[0]}–${BUILD[1]}`
              : ""}
            .
          </>
        ) : (
          "Which neighborhoods are gentrifying"
        )
      }
      lede={
        d === undefined ? (
          "Reading rents, building and sales…"
        ) : d === null ? (
          "Rents by tract aren't published yet."
        ) : (
          <>
            Gentrifying here means two things the data can show. First, the
            neighborhood started at or below the city's typical rent (
            {usd(d.cityStart)} a month in today's dollars, {d.from});{" "}
            {d.rows.length} of {d.considered} did. Second, it has since outpaced
            other neighborhoods on three measures: the real rise in its typical
            tract's rent to {d.to}, new buildings filed {BUILD[0]}–{BUILD[1]}{" "}
            per 1,000 homes, and the change in its median sale price
            {d.pYears ? ` from ${d.pYears[0]} to ${d.pYears[1]}` : ""}. The
            order is the average of the three percentiles, and each measure has
            its own rail.
          </>
        )
      }
      note={
        d
          ? "This is not displacement. Who moved out, and incomes and education, are in the census but not in this measure yet. Sale prices are in each year's dollars and depend on what sold. New-building filings stop at 2019 because DOB moved to a new system after that."
          : undefined
      }
      next={
        top && ask
          ? [
              { label: `Map ${name(top.id)}`, go: () => go(top.id) },
              {
                label: "Where rent rose fastest",
                go: () => ask("where is rent rising fastest"),
              },
              {
                label: "Where new apartments are built",
                go: () => ask("where are new apartments being built"),
              },
            ]
          : undefined
      }
    >
      {shown.length && d ? (
        <>
          <div
            {...stylex.props(s.head)}
            aria-hidden="true"
            style={{ gridTemplateColumns: COLS }}
          >
            <span />
            <span {...stylex.props(g.parts)}>
              {["Real rent", "Building /1k", "Sale prices"].map((h) => (
                <span key={h} {...stylex.props(s.hcol)}>
                  {h}
                </span>
              ))}
            </span>
          </div>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => {
              const vals: [number | null, string][] = [
                [r.rent, pc(r.rent)],
                [r.build, r.build == null ? "–" : num(r.build)],
                [r.price, r.price == null ? "–" : pc(r.price)],
              ];
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => go(r.id)}
                    {...stylex.props(s.row, s.button)}
                    style={{ gridTemplateColumns: COLS }}
                  >
                    <span {...stylex.props(s.n)}>{i + 1}</span>
                    <span {...stylex.props(s.who)}>
                      <span {...stylex.props(s.name, i === 0 && s.strong)}>
                        {name(r.id)}
                      </span>
                      <span {...stylex.props(s.sub)}>
                        started at {usd(r.start)} · {ord(r.score)} percentile on
                        average
                      </span>
                      <span {...stylex.props(g.parts)}>
                        {vals.map(([v, label], k) => (
                          <span key={k} {...stylex.props(s.cell)}>
                            <span {...stylex.props(s.val, g.cap)}>{label}</span>
                            {v != null ? (
                              <Rail
                                scale={d.scales[k]!}
                                value={v}
                                strong={i === 0}
                                title={`${label}, higher than ${r.pcts[k]}% of neighborhoods`}
                              />
                            ) : null}
                          </span>
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {top ? (
            <WorthKnowing
              level="nta"
              id={top.id}
              name={name(top.id)}
              boot={boot}
              nav={nav}
              skip={
                new Set([
                  "rent",
                  "sales",
                  "dobbisjobs",
                  "dobbisjobs.new-building",
                ])
              }
              lead={`Also true of ${name(top.id)}:`}
            />
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
