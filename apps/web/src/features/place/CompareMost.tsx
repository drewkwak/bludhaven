// "Astoria vs Long Island City" (usefulness Q18): two to four neighborhoods side by side on the
// measures where they differ most. Rent leads (ACS 5-year, today's dollars); then every dataset the
// profile index ranks, by the largest gap between the places' percentiles among all neighborhoods,
// each place's count and percentile beside. A row maps that dataset with the places selected.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type LayerId } from "@bludhaven/schema";
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import {
  loadCube,
  loadIds,
  loadManifest,
  useAsync,
  type Places,
} from "../../lib/data";
import { differences } from "../../lib/differences";
import type { AroundRow, RankFile } from "../../lib/profile";
import { pubJson } from "../../lib/pub";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";

const ord = (n: number) => {
  const r = Math.round(n);
  return `${r}${r % 100 >= 11 && r % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][r % 10] ?? "th")}`;
};
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const st = stylex.create({
  v: { display: "grid", rowGap: "1px", textAlign: "end", minWidth: 0 },
  // The dataset's name gets the row's full width; the places' values sit beneath it in equal columns.
  span: { gridColumn: "1 / -1" },
});

export function CompareMost({
  ids,
  boot,
  places,
  nav,
  ask,
}: {
  ids: string[];
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "around");
    if (!m?.profiles) return null;
    const [rows, ranks] = await Promise.all([
      Promise.all(
        ids.map((id) =>
          pubJson<AroundRow>(`${m.profiles}nta/${id}.json`).catch(
            () => ({}) as AroundRow,
          ),
        ),
      ),
      Promise.all(
        ids.map((id) =>
          pubJson<RankFile>(`${m.profiles}rank/nta/${id}.json`).catch(
            () => null,
          ),
        ),
      ),
    ]);
    if (ranks.some((r) => !r)) return null;
    const keep = (ds: string) =>
      !!LAYER_INFO[ds as LayerId] &&
      !!boot.root.datasets[ds] &&
      !indexEntry(ds)?.archived &&
      (indexEntry(ds)?.tier ?? 1) === 1;
    const diffs = differences(
      ranks.map((r) => r!.ds),
      keep,
    );
    // Rent first, when the neighborhood cube has it.
    const rent = await loadManifest(boot.root, boot.datasets, "rent");
    const e = rent?.cubes["acs5_nta.nta.2020"],
      p = e?.series["real-all"];
    let rents: (number | null)[] | undefined, period: string | undefined;
    if (e && p) {
      const [rids, c] = await Promise.all([loadIds(e.ids), loadCube(p)]);
      const y = c.years[c.years.length - 1]!;
      rents = ids.map((id) => {
        const i = rids.indexOf(id);
        const v = i >= 0 ? y.value[i] : undefined;
        return v == null || v === NO_VALUE ? null : v * (e.scale ?? 1);
      });
      period = e.periods?.[String(y.year)];
    }
    return { rows, diffs, rents, period };
  }, [ids.join()]).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  // "Astoria (North)-Ditmars-Steinway" reads "Astoria (North)"; the full name when two would read alike.
  const short = (id: string) => {
    const a = name(id).split("-")[0]!.trim();
    return ids.some((o) => o !== id && name(o).split("-")[0]!.trim() === a)
      ? name(id)
      : a;
  };
  const dsName = (ds: string) => LAYER_INFO[ds as LayerId]?.name ?? ds;
  const go = (ds: string) =>
    nav(
      {
        layers: [ds as LayerId, "boro"],
        sel: ids.map((id) => `nta:${id}`),
        level: "nta",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const cols = `repeat(${ids.length}, minmax(0,1fr))`;
  const top = d?.diffs[0];
  const names = ids.map(short);
  return (
    <Answer
      label="Where they differ most"
      kick={`Compare · ${ids.length} neighborhoods · every ranked dataset`}
      headline={
        top && d ? (
          <>
            {names.length > 2
              ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
              : names.join(" and ")}{" "}
            differ most on {dsName(top.ds).toLowerCase()}:{" "}
            {names
              .map((n, i) => `${n} sits in the ${ord(top.pcts[i]!)} percentile`)
              .join(", ")}{" "}
            of the city's neighborhoods.
          </>
        ) : (
          `${names.join(" vs ")}`
        )
      }
      lede={
        d === undefined
          ? "Reading every dataset for each place…"
          : d === null
            ? "The profile index isn't published for these neighborhoods yet."
            : `Each place's percentile among all neighborhoods on each dataset (per home where the index has homes, else by count), the latest year; the datasets with the largest gaps come first. ${d.diffs.length ? "" : "No dataset separates them by 20 points or more."}`
      }
      note={
        d
          ? "A percentile says where a place falls among all neighborhoods, not whether a gap is clear of chance; counts follow population, so a bigger place ranks higher on most records. Rent is the median gross rent, with a margin of error the census publishes."
          : undefined
      }
      next={
        ask
          ? ids.map((id) => ({
              label: `Everything about ${short(id)}`,
              go: () =>
                nav(
                  {
                    sel: [`nta:${id}`],
                    query: {
                      op: "profile",
                      entities: [{ kind: "nta", id }],
                      measures: [{ preset: "all" }],
                      time: { kind: "latest" },
                      norm: { kind: "per", denominator: "homes" },
                    },
                  },
                  { push: true },
                ),
            }))
          : undefined
      }
    >
      {d ? (
        <>
          <div
            {...stylex.props(s.head)}
            aria-hidden="true"
            style={{ gridTemplateColumns: cols }}
          >
            {names.map((n) => (
              <span key={n} {...stylex.props(s.hcol, st.v)}>
                {n}
              </span>
            ))}
          </div>
          <ol {...stylex.props(s.rows)}>
            {d.rents && d.rents.some((v) => v != null) ? (
              <li>
                <button
                  type="button"
                  onClick={() => go("rent")}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: cols }}
                >
                  <span {...stylex.props(s.who, st.span)}>
                    <span {...stylex.props(s.name, s.strong)}>Median rent</span>
                    <span {...stylex.props(s.sub)}>
                      {d.period ?? "latest"} · today's dollars
                    </span>
                  </span>
                  {d.rents.map((v, i) => (
                    <span key={i} {...stylex.props(s.val, s.strong)}>
                      {v == null ? "–" : usd(v)}
                    </span>
                  ))}
                </button>
              </li>
            ) : null}
            {d.diffs.map((x) => (
              <li key={x.ds}>
                <button
                  type="button"
                  onClick={() => go(x.ds)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: cols }}
                >
                  <span {...stylex.props(s.who, st.span)}>
                    <span {...stylex.props(s.name)}>{dsName(x.ds)}</span>
                    <span {...stylex.props(s.sub)}>
                      {Math.round(x.gap)} points apart
                    </span>
                  </span>
                  {x.pcts.map((p, i) => (
                    <span key={i} {...stylex.props(st.v)}>
                      <span {...stylex.props(s.val, i === x.hi && s.strong)}>
                        {count(d.rows[i]![x.ds]?.[1] ?? 0)}
                      </span>
                      <span {...stylex.props(s.sub)}>{ord(p)}</span>
                    </span>
                  ))}
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
