// "Where are rent-stabilized units disappearing?" (usefulness Q39): neighborhoods by stabilized units
// lost between the first and last tax bills on file (the rentstab cubes), with the share of what each
// had, and the buildings citywide that lost the most (the buildings set's top file). Rows map the
// neighborhood; buildings open their report card.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { stabLosses } from "../../lib/stabilized";
import { boroughOfBbl, type TopLots } from "../../lib/topLots";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { titleCase } from "./failing";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
const BLDGS = 5;
const COLS = "20px minmax(0,1fr) 112px";
const pc = (v: number) => `${Math.round(v * 100)}%`;
const st = stylex.create({ h: { margin: "14px 0 4px" } });

export function StabLoss({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "rentstab");
    const e = m?.cubes["rentstab.nta.2020"];
    const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
    if (!e || !path) return null;
    const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
    const a = cube.years[0]!, b = cube.years[cube.years.length - 1]!;
    const col = (y: typeof a) => Array.from(y.value, (v) => (v === NO_VALUE ? null : v * (e.scale ?? 1)));
    const rows = stabLosses(ids, col(a), col(b));
    const bm = await loadManifest(boot.root, boot.datasets, "buildings");
    const top = bm?.files?.top ? await pubJson<TopLots>(bm.files.top).catch(() => undefined) : undefined;
    const h = m!.headline as { city?: { years: number[]; values: number[] }; caveat?: string } | undefined;
    const cv = h?.city?.values;
    return { rows, from: a.year, to: b.year, cityFrom: cv?.[0], cityTo: cv?.[cv.length - 1], caveat: h?.caveat, lots: top?.stabLost?.slice(0, BLDGS) ?? [], scale: railScale(rows.map((r) => r.lost)) };
  }, []).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) => nav({ layers: ["rentstab" as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined }, { push: true });
  const shown = d?.rows.filter((r) => r.lost > 0).slice(0, SHOWN) ?? [];
  const top = shown[0];
  const cityLost = d?.cityFrom != null && d.cityTo != null ? d.cityFrom - d.cityTo : undefined;
  return (
    <Answer
      label={msg.pl2_sl_label()}
      kick={d ? msg.pl2_sl_kick_years({ from: String(d.from), to: String(d.to) }) : msg.pl2_sl_kick()}
      headline={top && d ? msg.pl2_sl_headline({ name: name(top.id), from: String(d.from), to: String(d.to), lost: count(top.lost), share: pc(top.share), first: count(top.first), cityLost: cityLost != null && cityLost > 0 ? "yes" : "no", city: count(cityLost ?? 0) }) : msg.pl2_sl_title()}
      lede={d === undefined ? msg.pl2_sl_reading() : d === null ? msg.pl2_sl_unpublished()
        : msg.pl2_sl_lede({ from: String(d.from), to: String(d.to) })}
      note={d ? (d.caveat ?? msg.pl2_sl_note()) : undefined}
      next={top && ask ? [
        { label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) },
        { label: msg.pl2_nh_label(), go: () => ask("where are new apartments being built") },
      ] : undefined}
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
                    <span {...stylex.props(s.sub)}>{msg.pl2_sl_row({ first: count(r.first), last: count(r.last), share: pc(r.share) })}</span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>−{count(r.lost)}</span>
                    <Rail scale={d.scale} value={r.lost} strong={i === 0} title={msg.pl2_sl_rail({ lost: count(r.lost), share: pc(r.share), first: count(r.first) })} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {d.lots.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>{msg.pl2_sl_buildings()}</p>
              <ol {...stylex.props(s.rows)}>
                {d.lots.map(([bbl, addr, a, b], i) => (
                  <li key={bbl}>
                    <a href={localHref(`/b/${bbl}#stabilized`)} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.n)}>{i + 1}</span>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name)}>{addr ? titleCase(addr) : msg.pl2_lot({ bbl })}</span>
                        <span {...stylex.props(s.sub)}>{boroughOfBbl(bbl).replace(/^the /, "")} · {count(a)} → {count(b)}</span>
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
