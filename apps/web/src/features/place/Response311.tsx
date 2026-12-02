// "Where do 311 complaints go unanswered longest?" (usefulness Q48): average days from a 311 request
// to its closing, by neighborhood, for the latest full year, from the 311x cubes' closed and
// days-open measures, for every request or one type the question names. Rows select the place.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { railScale } from "../../lib/rail";
import { cityDays, responseTimes } from "../../lib/response";
import { isResidentialNta } from "../../lib/rates";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";
import { lowerName } from "../../lib/lowerName";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const KINDS = 5;
const KCOLS = "minmax(0,1fr) 88px";
const st = stylex.create({ h: { margin: "14px 0 4px" } });
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

export function Response311({ cat, boot, places, nav, ask }: { cat?: string; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "311x");
    const suf = cat ? `.${cat}` : "";
    const cc = m?.cubes[`311x.nta.2020.closed${suf}`], dc = m?.cubes[`311x.nta.2020.days_open${suf}`];
    if (!cc || !dc) return null;
    const [ids, c, dd] = await Promise.all([loadIds(cc.ids), loadCube(cc.series.nominal ?? Object.values(cc.series)[0]!), loadCube(dc.series.nominal ?? Object.values(dc.series)[0]!)]);
    const now = new Date().getFullYear();
    const year = c.years.map((y) => y.year).filter((y) => y < now).pop() ?? c.years[c.years.length - 1]!.year;
    const val = (cube: typeof c, scale: number) => Array.from(cube.years.find((y) => y.year === year)?.value ?? [], (v) => (v === NO_VALUE ? null : v * scale));
    const all = responseTimes(ids, val(c, cc.scale ?? 1), val(dd, dc.scale ?? 1));
    const rows = all.filter((r) => isResidentialNta(r.id));
    const label = (m!.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories?.find((x) => x.key === cat)?.label;
    // With no kind asked: each kind's citywide average for the same year, slowest first.
    const cats = (m!.headline as { categories?: { key: string; label: string }[] } | undefined)?.categories ?? [];
    const kinds = cat ? [] : (await Promise.all(cats.map(async (k) => {
      const kc = m!.cubes[`311x.nta.2020.closed.${k.key}`], kd = m!.cubes[`311x.nta.2020.days_open.${k.key}`];
      if (!kc || !kd) return null;
      const [c1, d1] = await Promise.all([loadCube(kc.series.nominal ?? Object.values(kc.series)[0]!), loadCube(kd.series.nominal ?? Object.values(kd.series)[0]!)]);
      const r = responseTimes(ids, val(c1, kc.scale ?? 1), val(d1, kd.scale ?? 1), 1);
      const days = cityDays(r);
      return days == null ? null : { key: k.key, label: k.label, days, closed: r.reduce((a, x) => a + x.closed, 0) };
    }))).filter((x): x is NonNullable<typeof x> => !!x && !/^other\b/i.test(x.label)).sort((a, b) => b.days - a.days);
    return { year, rows, city: cityDays(all), label, kinds, scale: railScale(rows.map((r) => r.days)) };
  }, [cat]).data;
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) => nav({ layers: ["311x" as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], cat, query: undefined }, { push: true });
  const what = d?.label ? msg.pl2_r311_what_cat({ label: lowerName(d.label) }) : msg.pl2_r311_what();
  const top = shown[0];
  return (
    <Answer
      label={msg.pl2_r311_label()}
      kick={d ? msg.pl2_r311_kick_year({ year: String(d.year) }) : msg.pl2_r311_kick()}
      headline={top && d ? cap(msg.pl2_r311_headline({ what, name: name(top.id), days: top.days.toFixed(1), vsCity: d.city != null ? "yes" : "no", city: String(d.city ?? "") })) : msg.pl2_r311_title({ what })}
      lede={d === undefined ? msg.pl2_r311_reading() : d === null ? msg.pl2_r311_unpublished()
        : msg.pl2_r311_lede({ year: String(d.year) })}
      note={d ? msg.pl2_r311_note() : undefined}
      next={d && ask ? (cat ? [{ label: msg.pl2_r311_every(), go: () => ask("where do 311 complaints go unanswered longest") }] : d.kinds.slice(0, 3).map((k) => ({ label: msg.pl2_r311_only({ label: k.label }), go: () => ask(`where do ${lowerName(k.label)} requests take longest to close`) }))) : undefined}
    >
      {shown.length && d ? (
        <>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => go(r.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>{msg.pl2_r311_closed_requests({ count: r.closed, n: count(r.closed) })}</span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{msg.pl2_r311_days({ days: r.days.toFixed(1) })}</span>
                    <Rail scale={d.scale} value={r.days} strong={i === 0} title={msg.pl2_r311_rail({ days: r.days.toFixed(1) })} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {d.kinds.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>{msg.pl2_r311_kinds()}</p>
              <ol {...stylex.props(s.rows)}>
                {d.kinds.slice(0, KINDS).map((k) => (
                  <li key={k.key}>
                    <button type="button" onClick={() => ask?.(`where do ${lowerName(k.label)} requests take longest to close`)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: KCOLS }}>
                      <span {...stylex.props(s.who)}><span {...stylex.props(s.name)}>{k.label}</span><span {...stylex.props(s.sub)}>{msg.pl2_r311_closed({ count: k.closed, n: count(k.closed) })}</span></span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{msg.pl2_r311_days({ days: k.days.toFixed(1) })}</span></span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} lead={msg.pl2_also_true_of({ name: name(top.id) })} /> : null}
        </>
      ) : null}
    </Answer>
  );
}
