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
import { m as msg } from "../../paraglide/messages.js";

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
          title: msg.pl2_rv_map_title(),
          unit: msg.pl2_rv_map_unit({ year: String(d.last.year) }),
          high: msg.pl2_rv_high(),
          low: msg.pl2_rv_low(),
        }
      : null,
    [d],
  );
  const call = r ? (r.side === "worse" ? "no" : r.side === "better" ? "yes" : "typical") : undefined;
  const side = r ? (r.ratio >= 1.15 ? "above" : r.ratio <= 0.87 ? "below" : "close") : "close";
  const off = r ? String(Math.round(Math.abs(r.ratio - 1) * 100)) : "";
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
      kick={d?.last ? msg.pl2_rv_kick_year({ name, year: String(d.last.year) }) : msg.pl2_rv_kick({ name })}
      headline={
        call && r
          ? msg.pl2_rv_headline({ call: t.calls[call], name, rent: usd(r.rent), side, p: off, city: usd(r.city) })
          : msg.pl2_rs_expensive({ asked: name })
      }
      lede={
        d === undefined
          ? msg.pl2_rv_reading()
          : d === null || !r
            ? msg.pl2_rv_unpublished({ name })
            : msg.pl2_rv_lede({ n: String(r.among) })
      }
      note={
        r
          ? [msg.pl2_rv_note(), ...(r.capped ? [msg.pl2_rv_capped()] : []), t.sources].join(" ")
          : undefined
      }
      next={ask ? t.more(name).map(([label, q]) => ({ label, go: () => ask(q) })) : undefined}
    >
      {r ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
            <span />
            <span {...stylex.props(s.hcol, st.end)}>{msg.pl2_here()}</span>
            <span {...stylex.props(s.hcol, st.end)}>{msg.pl2_typical()}</span>
          </div>
          <ol {...stylex.props(s.rows)} aria-label={msg.pl2_rv_rows()}>
            <li>
              <button
                type="button"
                onClick={go}
                {...stylex.props(s.row, s.button)}
                style={{ gridTemplateColumns: COLS }}
              >
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, r.side !== "same" && s.strong)}>{msg.pl2_rv_median()}</span>
                  <span {...stylex.props(s.sub)}>
                    {msg.pl2_rv_rank({ hi: r.pct >= 50 ? "yes" : "no", p: String(r.pct >= 50 ? r.pct : 100 - r.pct), n: String(r.among) })}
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
                    <span {...stylex.props(s.name)}>{msg.pl2_rv_since({ year: String(r.rise.from) })}</span>
                    <span {...stylex.props(s.sub)}>
                      {msg.pl2_rv_rise({ pace: Math.abs(r.rise.here - r.rise.city) < 0.03 ? "same" : r.rise.here > r.rise.city ? "faster" : "slower" })}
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
