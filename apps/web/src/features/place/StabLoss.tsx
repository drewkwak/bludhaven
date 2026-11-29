// "Where are rent-stabilized units disappearing?" (usefulness Q39): neighborhoods by stabilized units
// lost between the first and last tax bills on file (the rentstab cubes), with the share of what each
// had, and the buildings citywide that lost the most (the buildings set's top file). Rows map the
// neighborhood; buildings open their report card.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import {
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
  type Places,
} from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { stabLosses } from "../../lib/stabilized";
import { boroughOfBbl, type TopLots } from "../../lib/topLots";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { titleCase } from "./failing";

const SHOWN = 12;
const BLDGS = 5;
const COLS = "20px minmax(0,1fr) 112px";
const pc = (v: number) => `${Math.round(v * 100)}%`;
const st = stylex.create({ h: { margin: "14px 0 4px" } });

export function StabLoss({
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
    const m = await loadManifest(boot.root, boot.datasets, "rentstab");
    const e = m?.cubes["rentstab.nta.2020"];
    const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
    if (!e || !path) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const a = cube.years[0]!,
      b = cube.years[cube.years.length - 1]!;
    const col = (y: typeof a) =>
      Array.from(y.value, (v) => (v === NO_VALUE ? null : v * (e.scale ?? 1)));
    const rows = stabLosses(ids, col(a), col(b));
    const bm = await loadManifest(boot.root, boot.datasets, "buildings");
    const top = bm?.files?.top
      ? await pubJson<TopLots>(bm.files.top).catch(() => undefined)
      : undefined;
    const h = m!.headline as
      | { city?: { years: number[]; values: number[] }; caveat?: string }
      | undefined;
    const cv = h?.city?.values;
    return {
      rows,
      from: a.year,
      to: b.year,
      cityFrom: cv?.[0],
      cityTo: cv?.[cv.length - 1],
      caveat: h?.caveat,
      lots: top?.stabLost?.slice(0, BLDGS) ?? [],
      scale: railScale(rows.map((r) => r.lost)),
    };
  }, []).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) =>
    nav(
      {
        layers: ["rentstab" as LayerId, "boro"],
        sel: [`nta:${id}`],
        level: "nta",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const shown = d?.rows.filter((r) => r.lost > 0).slice(0, SHOWN) ?? [];
  const top = shown[0];
  const cityLost =
    d?.cityFrom != null && d.cityTo != null ? d.cityFrom - d.cityTo : undefined;
  return (
    <Answer
      label="Disappearing rent-stabilized homes"
      kick={`Rank · stabilized units lost · neighborhoods${d ? ` · ${d.from}–${d.to}` : ""}`}
      headline={
        top && d ? (
          <>
            {name(top.id)} lost the most rent-stabilized homes on its tax bills
            from {d.from} to {d.to}: {count(top.lost)}, {pc(top.share)} of the{" "}
            {count(top.first)} it had
            {cityLost != null && cityLost > 0
              ? `. The city lost ${count(cityLost)}`
              : ""}
            .
          </>
        ) : (
          "Where rent-stabilized homes are disappearing"
        )
      }
      lede={
        d === undefined
          ? "Reading stabilized units on tax bills…"
          : d === null
            ? "Stabilized units by neighborhood aren't published yet; each building's report card has its own."
            : `Units each building's tax bill lists as rent-stabilized, summed by neighborhood, in ${d.from} against ${d.to}, among neighborhoods with at least 100 in ${d.from}. Each rail is every one of them: the notch is the median.`
      }
      note={
        d
          ? (d.caveat ??
            "A building counts only in years it has a bill on file, and the source changed in 2018, so a small loss may be a gap in the record. Units leave stabilization through deregulation, conversion, demolition or the end of a tax-break term.")
          : undefined
      }
      next={
        top && ask
          ? [
              { label: `Map ${name(top.id)}`, go: () => go(top.id) },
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
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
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
                      {count(r.first)} → {count(r.last)} · {pc(r.share)} lost
                    </span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>
                      −{count(r.lost)}
                    </span>
                    <Rail
                      scale={d.scale}
                      value={r.lost}
                      strong={i === 0}
                      title={`${count(r.lost)} stabilized units lost, ${pc(r.share)} of ${count(r.first)}`}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {d.lots.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>
                Buildings that lost the most
              </p>
              <ol {...stylex.props(s.rows)}>
                {d.lots.map(([bbl, addr, a, b], i) => (
                  <li key={bbl}>
                    <a
                      href={`/b/${bbl}#stabilized`}
                      {...stylex.props(s.row, s.anchor)}
                      style={{ gridTemplateColumns: COLS }}
                    >
                      <span {...stylex.props(s.n)}>{i + 1}</span>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name)}>
                          {addr ? titleCase(addr) : `Lot ${bbl}`}
                        </span>
                        <span {...stylex.props(s.sub)}>
                          {boroughOfBbl(bbl).replace(/^the /, "")} · {count(a)}{" "}
                          → {count(b)}
                        </span>
                      </span>
                      <span {...stylex.props(s.val)}>−{count(a - b)}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
