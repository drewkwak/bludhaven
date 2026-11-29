// "Is Bushwick expensive?": the call in plain words first ("More expensive than most of the city"),
// from the neighborhood's median rent against the typical neighborhood's (ACS five-year, today's
// dollars), then how fast it rose against the city's typical rise, and the map of rents.
import * as stylex from "@stylexjs/stylex";
import { CubeFlag, NO_VALUE, type LayerId } from "@bludhaven/schema";
import { useAnswerMap } from "../../lib/answerPaint";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { PLACE_TOPICS, rentSide, type Side } from "../../lib/placeVerdict";
import { isResidentialNta } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";

const COLS = "minmax(0,1fr) 72px 72px";
const BACK = 5;
const st = stylex.create({ end: { textAlign: "end" } });
const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
};

export function RentVerdict({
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
  const t = PLACE_TOPICS.rent!;
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "rent");
    const e = m?.cubes["acs5_nta.nta.2020"];
    const path = e?.series["real-all"] ?? e?.series.nominal;
    if (!e || !path) return null;
    const [all, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const sc = e.scale ?? 1;
    const at = (k: number) => {
      const y = cube.years[k];
      if (!y) return undefined;
      const by = new Map<string, number>();
      all.forEach((id, i) => {
        const v = y.value[i]!;
        if (v !== NO_VALUE && isResidentialNta(id)) by.set(id, v * sc);
      });
      return { year: y.year, by, capped: new Set(all.filter((_, i) => !!(y.flags[i]! & CubeFlag.topCoded))) };
    };
    const last = at(cube.years.length - 1);
    const before = at(cube.years.findIndex((y) => y.year >= (last?.year ?? 0) - BACK));
    if (!last) return null;
    const mine = ids.map((id) => last.by.get(id)).filter((v): v is number => v != null);
    if (!mine.length || last.by.size < 10) return { last, rent: undefined };
    const rent = mine.reduce((a, b) => a + b, 0) / mine.length;
    const city = median([...last.by.values()]);
    const ratio = rent / city;
    const pct = Math.round(([...last.by.values()].filter((v) => v < rent).length / last.by.size) * 100);
    const side: Side = rentSide(ratio, pct);
    // The rise: the place's median against the typical neighborhood's, over the same years.
    let rise: { from: number; here: number; city: number } | undefined;
    if (before && before.year < last.year) {
      const was = ids.map((id) => before.by.get(id)).filter((v): v is number => v != null);
      const ch = [...last.by].flatMap(([id, v]) => {
        const w = before.by.get(id);
        return w ? [v / w - 1] : [];
      });
      if (was.length === mine.length && ch.length)
        rise = { from: before.year, here: rent / (was.reduce((a, b) => a + b, 0) / was.length) - 1, city: median(ch) };
    }
    return {
      last,
      rent: { rent, city, ratio, pct, side, rise, capped: ids.some((id) => last.capped.has(id)), among: last.by.size },
    };
  }, [ids.join("+")]).data;
  const ns = ids.map((k) => places?.nta[k]?.[0] ?? k);
  const base = ns[0]!.replace(/\s*\(.*\)$/, "");
  const name = ns.every((n) => n.startsWith(base)) ? base : ns.join(" and ");
  const r = d?.rent;
  useAnswerMap(
    d?.last
      ? {
          kind: "areas",
          level: "nta",
          values: Object.fromEntries(d.last.by),
          title: "Median rent",
          unit: `median gross rent in today's dollars, ${d.last.year}, by neighborhood`,
          high: "more expensive",
          low: "cheaper",
        }
      : null,
    [d],
  );
  const call = r ? (r.side === "worse" ? "no" : r.side === "better" ? "yes" : "typical") : undefined;
  const times = r
    ? r.ratio >= 1.15
      ? `a median rent of ${usd(r.rent)}, about ${Math.round((r.ratio - 1) * 100)}% above the typical neighborhood's ${usd(r.city)}`
      : r.ratio <= 0.87
        ? `a median rent of ${usd(r.rent)}, about ${Math.round((1 - r.ratio) * 100)}% below the typical neighborhood's ${usd(r.city)}`
        : `a median rent of ${usd(r.rent)}, close to the typical neighborhood's ${usd(r.city)}`
    : "";
  const pc = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
  const go = () =>
    nav(
      {
        layers: ["rent" as LayerId, "boro"],
        ...(ids.length > 1 ? { focus: `nta:${ids.join("+")}`, sel: [] } : { sel: [`nta:${ids[0]}`] }),
        level: "nta",
        query: undefined,
        steps: [],
      },
      { push: true },
    );
  return (
    <Answer
      label={t.label}
      kick={`Verdict · ${name} · median rent against the city${d?.last ? ` · ${d.last.year}` : ""}`}
      headline={
        call && r ? (
          <>
            {t.calls[call]}: {name} has {times}.
          </>
        ) : (
          `Is ${name} expensive?`
        )
      }
      lede={
        d === undefined
          ? "Reading rents by neighborhood…"
          : d === null || !r
            ? `Rents for ${name} aren't published yet, so there's no comparison with the city.`
            : `The median is what the middle renter pays, utilities included (gross rent), against the middle of all ${r.among} residential neighborhoods. It counts only when it is at least 15% off the typical neighborhood and in the city's upper or lower third.`
      }
      note={
        r
          ? `Medians cover every renter, including long-time tenants in rent-stabilized homes, so asking rents for a vacant apartment run higher.${r.capped ? " The census caps its highest rents, so this one may be higher still." : ""} ${t.sources}`
          : undefined
      }
      next={ask ? t.more(name).map(([label, q]) => ({ label, go: () => ask(q) })) : undefined}
    >
      {r ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
            <span />
            <span {...stylex.props(s.hcol, st.end)}>Here</span>
            <span {...stylex.props(s.hcol, st.end)}>Typical</span>
          </div>
          <ol {...stylex.props(s.rows)} aria-label="Here and in the typical neighborhood">
            <li>
              <button
                type="button"
                onClick={go}
                {...stylex.props(s.row, s.button)}
                style={{ gridTemplateColumns: COLS }}
              >
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, r.side !== "same" && s.strong)}>Median rent</span>
                  <span {...stylex.props(s.sub)}>
                    {r.pct >= 50 ? `higher than ${r.pct}%` : `lower than ${100 - r.pct}%`} of {r.among} neighborhoods
                  </span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, r.side !== "same" && s.strong)}>{usd(r.rent)}</span>
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val)}>{usd(r.city)}</span>
                </span>
              </button>
            </li>
            {r.rise ? (
              <li>
                <button
                  type="button"
                  onClick={go}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name)}>Change since {r.rise.from}</span>
                    <span {...stylex.props(s.sub)}>
                      {Math.abs(r.rise.here - r.rise.city) < 0.03
                        ? "about the typical neighborhood's rise"
                        : r.rise.here > r.rise.city
                          ? "faster than the typical neighborhood"
                          : "slower than the typical neighborhood"}
                      , in today's dollars
                    </span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val)}>{pc(r.rise.here)}</span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val)}>{pc(r.rise.city)}</span>
                  </span>
                </button>
              </li>
            ) : null}
          </ol>
        </>
      ) : null}
    </Answer>
  );
}
