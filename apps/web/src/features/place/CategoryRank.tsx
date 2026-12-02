// "Illegal parking hotspots", "which areas have the most ambulance calls?" (usefulness Q34, Q45): a
// dataset's category, or the whole dataset, ranked by place per 1,000 residents. Each row keeps the
// count beside the rate, and says what the place's calls are made of: the asked category's share of
// all the place's records against the city's share, or, with no category asked, its largest kind.
// "Hotspots" are where the reports are (QA-82): ranked by count, with the rate per resident beside,
// since a tract of offices and few residents reads as many times its neighbors per resident.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { byCountAsked, grainFor, topCategory, type Grain } from "../../lib/categoryRank";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame, type EventFrame } from "../../lib/eventFrame";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import { m as msg } from "../../paraglide/messages.js";
import { railScale } from "../../lib/rail";
import { APART_RATIO, loadAcs, ratesPer, setApart } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { lowerName } from "../../lib/lowerName";

const SHOWN = 12;
const COLS = "minmax(0,1fr) 112px";
const WORD = { nta: msg.pl_cat_word_nta, tract: msg.pl_cat_word_tract, zip: msg.pl_cat_word_zip } as const;
const WORD_CAP = { nta: msg.pl_cat_cap_nta, tract: msg.pl_cat_cap_tract, zip: msg.pl_cat_cap_zip } as const;
const ONE = { nta: msg.pl_cat_one_nta, tract: msg.pl_cat_one_tract, zip: msg.pl_cat_one_zip } as const;
const st = stylex.create({ span: { gridColumn: "1 / -1" } });
const pc = (v: number) => `${v < 0.1 ? (v * 100).toFixed(1) : Math.round(v * 100)}%`;
const counts = (ef: EventFrame) => new Map(ef.frame.ids.flatMap((id, i) => { const v = ef.frame.areas[i]!.value; return v == null ? [] : [[id, v] as const]; }));
const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

export function CategoryRank({ dataset, cat, q = "", boot, places, nav, ask }: { dataset: string; cat?: string; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const [man, acs] = await Promise.all([loadManifest(boot.root, boot.datasets, dataset), loadAcs(boot)]);
    if (!man || !acs) return null;
    // The grain asked for, among those the dataset is counted at (EMS is by ZIP code only).
    const level = grainFor(q, (["tract", "nta", "zip"] as const).filter((g) => man.cubes[`${dataset}.${g}.2020`]));
    if (!level) return null;
    const [ef, all] = await Promise.all([eventFrame(man, 9999, cat, undefined, level), cat ? eventFrame(man, 9999, undefined, undefined, level) : undefined]);
    if (!ef || ef.level !== level || (cat && ef.cat !== cat)) return null;
    const mine = counts(ef), total = all ? counts(all) : mine;
    const byCount = byCountAsked(q);
    // A place many times every other's rate is a pile-up, named beside the rank, not ranked first.
    const { kept: rated, apart } = (() => { const all = ratesPer(acs, level, "residents", [...mine].map(([id, v]) => ({ id, v }))); return byCount ? { kept: all, apart: [] } : setApart(all); })();
    const rateOf = new Map(rated.map((r) => [r.id, r.v]));
    const rows = byCount
      ? [...mine].filter(([, n]) => n > 0).map(([id, n]) => ({ id, n, v: n, rate: rateOf.get(id), den: undefined as number | undefined })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))
      : rated.sort((a, b) => b.v - a.v || b.n - a.n).map((r) => ({ id: r.id, n: r.n, v: r.v, rate: r.v as number | undefined, den: r.den as number | undefined }));
    // With no category asked, what each listed place's records mostly are.
    const byCat = !cat && ef.categories.length
      ? (await Promise.all(ef.categories.map(async (c) => { const f = await eventFrame(man, 9999, c.key, undefined, level); return f?.cat === c.key ? { key: c.key, label: c.label, v: counts(f) } : null; }))).filter((x): x is NonNullable<typeof x> => !!x)
      : [];
    const values = rows.map((r) => r.v);
    const rates = rated.map((r) => r.v).sort((a, b) => a - b);
    return {
      level, rows, byCount, apart, typicalRate: rates.length ? rates[rates.length >> 1]! : 0, total, byCat, period: ef.period, label: ef.catLabel, noun: ef.unit.split(".")[0] || "records",
      cityShare: cat ? sum(mine) / Math.max(1, sum(total)) : undefined,
      typical: values.length ? values.slice().sort((a, b) => a - b)[values.length >> 1]! : 0, scale: railScale(values),
    };
  }, [dataset, cat, q]).data;
  const level: Grain = d?.level ?? "nta";
  const name = (id: string) => (level === "nta" ? places?.nta[id]?.[0] : level === "zip" ? msg.pl_zip({ id }) : places?.tract[id] ? `${places.tract[id][0].replace("Census tract", "Tract")} · ${places.nta[places.tract[id][1]]?.[0] ?? ""}` : undefined) ?? id;
  const what = d ? (d.label ? `${lowerName(d.label)} ${d.noun}` : d.noun) : msg.pl_cat_records();
  const go = (id: string) => nav({ layers: [dataset as LayerId, "boro"], sel: [`${level}:${id}`], level, cat, rank: "top", steps: [], query: undefined }, { push: true });
  const share = (id: string) => (d && cat ? (d.rows.find((r) => r.id === id)?.n ?? 0) / Math.max(1, d.total.get(id) ?? 0) : undefined);
  const sub = (id: string) => {
    if (!d) return "";
    if (cat) { const v = share(id); return v != null && d.cityShare != null ? msg.pl_cat_share({ share: pc(v), city: pc(d.cityShare) }) : ""; }
    const t = topCategory(id, d.byCat, d.total.get(id) ?? 0);
    return t ? msg.pl_cat_most_kind({ kind: lowerName(t.label), share: pc(t.share) }) : "";
  };
  // Per resident, the map shows the same rates as the list, not the dataset's raw counts, which
  // order places differently. By count, the dataset's own map already shows what the list ranks.
  useAnswerMap(d?.rows.length && !d.byCount ? {
    kind: "areas", level, digits: d.typicalRate < 10 ? 1 : 0, over: true,
    values: Object.fromEntries([...d.rows, ...d.apart].map((r) => [r.id, d.typicalRate < 10 ? Math.round(r.v * 10) / 10 : Math.round(r.v)])),
    title: msg.pl_cat_map_title({ what: `${what[0]!.toUpperCase()}${what.slice(1)}` }), unit: msg.pl_cat_map_unit({ period: d.period, one: ONE[level]() }), high: msg.pl_cat_map_high(), low: msg.pl_cat_map_low(),
  } : null, [d, what]);
  const hover = useRowHover();
  const top = d?.rows[0];
  const topShare = top ? share(top.id) : undefined;
  return (
    <Answer
      label={msg.pl_cat_most({ what })}
      kick={(d?.byCount ? (d ? msg.pl_cat_kick_count_period : msg.pl_cat_kick_count) : d ? msg.pl_cat_kick_rate_period : msg.pl_cat_kick_rate)({ what, places: WORD[level](), period: d?.period ?? "" })}
      headline={top && d ? (() => {
        // A second sentence when a category was asked: its share of the place's records against the city's.
        const they = topShare != null && d.cityShare ? msg.pl_cat_they_are({ share: pc(topShare), noun: d.noun, city: pc(d.cityShare) }) : "";
        const first = d.byCount
          ? top.rate != null && d.typicalRate
            ? msg.pl_cat_headline_count_rate({ top: name(top.id), what, n: count(top.n), period: d.period, rate: num(top.rate), typical: num(d.typicalRate), one: ONE[level]() })
            : msg.pl_cat_headline_count({ top: name(top.id), what, n: count(top.n), period: d.period })
          : d.typical
            ? msg.pl_cat_headline_rate_times({ top: name(top.id), what, rate: num(top.v), period: d.period, n: count(top.n), times: num(top.v / d.typical), one: ONE[level]() })
            : msg.pl_cat_headline_rate({ top: name(top.id), what, rate: num(top.v), period: d.period, n: count(top.n) });
        return they ? `${first} ${they}` : first;
      })() : msg.pl_cat_most({ what })}
      lede={d === undefined ? msg.pl_cat_loading() : d === null ? (cat ? msg.pl_cat_missing_cat : msg.pl_cat_missing)({ one: ONE[level]() })
        : d.byCount ? msg.pl_cat_lede_count({ places: WORD_CAP[level](), what, period: d.period })
        : [msg.pl_cat_lede_rate({ places: WORD_CAP[level](), what, period: d.period, n: count(d.rows.length) }), cat ? msg.pl_cat_lede_share() : msg.pl_cat_lede_top(), msg.pl_cat_lede_notch()].join(" ")}
      note={d?.rows.length ? [
        d.apart.length ? msg.pl_cat_apart({ list: d.apart.map((a) => msg.pl_cat_apart_item({ name: name(a.id), rate: num(a.v), n: count(a.n) })).join("; "), ratio: String(APART_RATIO), one: ONE[level]() }) : "",
        d.byCount ? msg.pl_cat_note_count() : "",
        msg.pl_cat_note(),
      ].filter(Boolean).join(" ") : undefined}
      next={ask && top ? [
        { label: msg.pl_cat_next_rising({ name: name(top.id).split(" · ").pop() ?? "" }), go: () => ask(`is ${what} going up in ${level === "tract" ? places?.nta[places.tract[top.id]?.[1] ?? ""]?.[0] ?? name(top.id) : name(top.id)}`) },
        ...(level !== "zip" ? [{ label: level === "nta" ? msg.pl_cat_next_tract() : msg.pl_cat_next_nta(), go: () => ask(`${level === "nta" ? "hotspots of" : "neighborhoods with the most"} ${what}`) }] : []),
      ] : undefined}
    >
      {d?.rows.length ? (
        <>
          <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: COLS }}>
            <span /><span {...stylex.props(s.hcol)}>{d.byCount ? msg.pl_cat_col_count() : msg.pl_cat_col_rate()}</span>
          </div>
          <ol {...stylex.props(s.rows)}>
            {d.rows.slice(0, SHOWN).map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.who, st.span)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{i + 1}. {name(r.id)}</span>
                  </span>
                  <span {...stylex.props(s.sub)}>{[d.byCount ? (r.rate != null ? msg.pl_cat_row_rate({ rate: num(r.rate) }) : msg.pl_cat_row_few()) : count(r.n), sub(r.id)].filter(Boolean).join(" · ")}</span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{d.byCount ? count(r.n) : num(r.v)}</span>
                    <Rail scale={d.scale} value={r.v} strong={i === 0} title={d.byCount ? msg.pl_cat_rail_count({ n: count(r.n), what, one: ONE[level](), typical: count(d.typical) }) : msg.pl_cat_rail_rate({ rate: num(r.v), one: ONE[level](), typical: num(d.typical) })} />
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
