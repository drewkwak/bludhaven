// A share of a category, ranked (usefulness Q35, "where are street trees dying?"): for one dataset,
// the part of each place's count that falls in the asked categories, from the dataset's own category
// cubes, against the city's share. Any dataset with categories works; the words come from
// lib/share.ts or the category labels. Rows map the place.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { railScale } from "../../lib/rail";
import { pct, SHARE_WORDS, shareKey, shareRows } from "../../lib/share";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";
import { lowerName } from "../../lib/lowerName";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import { rankablePlace } from "../../lib/view";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const MIN = { nta: 300, tract: 50, zip: 300 } as const;
type Level = keyof typeof MIN;

export function ShareRank({ dataset, cats, q = "", boot, places, nav, ask }: { dataset: string; cats: string[]; q?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const level: Level = /\btracts?\b/i.test(q) ? "tract" : /\bzip/i.test(q) ? "zip" : "nta";
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, dataset);
    if (!m) return null;
    const [all, ...parts] = await Promise.all([undefined, ...cats].map((c) => eventFrame(m, 9999, c, undefined, level)));
    if (!all || all.level !== level || parts.some((p) => !p || p.level !== level)) return null;
    const val = (f: NonNullable<typeof all>) => f.frame.areas.map((a) => a.value);
    // Places people live only (QA-91): Jamaica Bay's parkland led "where are trees dying".
    const rows = shareRows(all.frame.ids, val(all), parts.map((p) => val(p!)), MIN[level]).filter((r) => rankablePlace(level, r.id, (t) => places?.tract[t]?.[1]));
    const h = m.headline as { city?: { values?: number[] }; cityByCategory?: Record<string, number[]> } | undefined;
    const cityAll = h?.city?.values?.at(-1);
    const cityPart = cats.reduce((a, c) => a + (h?.cityByCategory?.[c]?.at(-1) ?? 0), 0);
    const labels = cats.map((c) => all.categories.find((x) => x.key === c)?.label ?? c);
    return { rows, period: all.period, city: cityAll ? cityPart / cityAll : undefined, labels, scale: railScale(rows.map((r) => r.share)) };
  }, [dataset, cats.join(","), level, !!places]).data;
  const words = SHARE_WORDS[shareKey(dataset, cats)] ?? { what: msg.pl2_sr_what({ dataset }), part: d ? msg.pl2_sr_part({ labels: lowerName(new Intl.ListFormat(intlLocale(), { type: "disjunction" }).format(d.labels)) }) : "" };
  const name = (id: string) => (level === "nta" ? places?.nta[id]?.[0] : level === "zip" ? msg.pl2_zip({ id }) : places?.tract[id]?.[0].replace("Census tract", msg.pl2_tract_word())) ?? id;
  const one = msg.pl2_level_one({ level }), many = msg.pl2_level_many({ level });
  const go = (id: string) => nav({ layers: [dataset as LayerId, "boro"], sel: [`${level}:${id}`], level, rank: undefined, steps: [], cat: cats[0], query: undefined }, { push: true });
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  const times = top && d?.city ? top.share / d.city : undefined;
  const dying = cats.includes("poor");
  // The map shows the same shares (QA-89), not rent under the answer.
  const hover = useRowHover();
  useAnswerMap(d?.rows.length ? {
    kind: "areas", level, values: Object.fromEntries(d.rows.map((r) => [r.id, Math.round(r.share * 1000) / 10])), digits: 1,
    title: msg.pl2_sr_map_title({ what: words.what, part: words.part }), unit: msg.pl2_sr_map_unit({ level: one, what: words.what, period: d.period }), high: msg.pl2_sr_high(), low: msg.pl2_sr_low(),
  } : null, [d, words.what, words.part]);
  return (
    <Answer
      label={msg.pl2_sr_label({ what: words.what })}
      kick={d ? msg.pl2_sr_kick_period({ part: words.part, levels: many, period: d.period }) : msg.pl2_sr_kick({ part: words.part, levels: many })}
      headline={top && d
        ? msg.pl2_sr_headline({ name: name(top.id), what: words.what, part: words.part, pct: pct(top.share), n: count(top.n), total: count(top.total), vsCity: d.city != null ? "yes" : "no", city: d.city != null ? pct(d.city) : "", times: times && times >= 1.5 ? "yes" : "no", ratio: times ? times.toFixed(1) : "" })
        : msg.pl2_sr_fallback({ what: words.what, part: words.part })}
      lede={d === undefined ? msg.pl2_sr_reading({ what: words.what }) : d === null ? msg.pl2_sr_unpublished({ what: `${words.what[0]!.toUpperCase()}${words.what.slice(1)}` })
        : msg.pl2_sr_lede({ level: one, what: words.what, part: words.part, n: String(d.rows.length), levels: many, min: String(MIN[level]) })}
      note={words.note ?? (d ? msg.pl2_sr_note() : undefined)}
      next={top && ask ? [
        { label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) },
        dying ? { label: msg.pl2_sr_healthiest(), go: () => ask(`where are street trees healthiest`) } : { label: msg.pl2_sr_dying(), go: () => ask(`where are street trees dying`) },
        { label: level === "tract" ? msg.pl2_by_nta() : msg.pl2_by_tract(), go: () => ask(`where are street trees ${dying ? "dying" : "healthiest"}${level === "tract" ? "" : " by tract"}`) },
      ] : undefined}
    >
      {shown.length && d ? (
        <>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>{msg.pl2_n_of({ n: count(r.n), total: count(r.total) })}</span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{pct(r.share)}</span>
                    <Rail scale={d.scale} value={r.share} strong={i === 0} title={msg.pl2_sr_rail({ pct: pct(r.share), what: words.what, part: words.part })} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {top ? <WorthKnowing level={level} id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set(cats.map((c) => `${dataset}.${c}`).concat(dataset))} lead={msg.pl2_also_true_of({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}
