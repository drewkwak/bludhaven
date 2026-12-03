// "How has Bushwick changed since 2010?" (usefulness Q19): small multiples for one neighborhood.
// Rent leads (its typical tract against the city's typical tract, in today's dollars); then every
// yearly count the profile index ranks, ordered by how far the place's change strayed from the
// city's (lib/changeSince). Each row has the place's line with the city's beside it, scaled to start
// at the same height, so a gap that opens is the neighborhood's own. A row maps that dataset.
import * as stylex from "@stylexjs/stylex";
import { CubeFlag, NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import { indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { moved, mostMoved, type Moved } from "../../lib/changeSince";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { placementWords } from "../../lib/placement";
import { medianOf } from "../../lib/gentrify";
import type { RankFile } from "../../lib/profile";
import { pubJson } from "../../lib/pub";
import type { Nav } from "../shell/Workspace";
import { Answer, num, s } from "./Answer";
import { Spark } from "./Spark";
import { lowerName } from "../../lib/lowerName";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const COLS = "minmax(0,1fr) 64px 72px";
// The dataset's name takes the row's width; its numbers, line and change sit beneath.
const st = stylex.create({ span: { gridColumn: "1 / -1" }, end: { textAlign: "end" } });
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const usd = (v: number) => `$${Math.round(v).toLocaleString(intlLocale())}`;
const at = (c: Cube, year: number, i: number) => { const v = c.years.find((y) => y.year === year)?.value[i]; return v == null || v === NO_VALUE ? null : v; };

interface Row extends Moved { place: (number | null)[]; city: (number | null)[]; rent?: boolean; capped?: boolean; placed?: string }

export function ChangeSince({ id, from, boot, places, nav, ask }: { id: string; from?: number; boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const ids = id.split("+");
  const d = useAsync(async () => {
    if (!places) return undefined;
    const now = new Date().getFullYear();
    const start = from ?? now - 15;
    const am = await loadManifest(boot.root, boot.datasets, "around");
    const rank = am?.profiles ? await pubJson<RankFile>(`${am.profiles}rank/nta/${ids[0]}.json`).catch(() => null) : null;
    const keep = (ds: string) => !!LAYER_INFO[ds as LayerId] && !!boot.root.datasets[ds] && !indexEntry(ds)?.archived && (indexEntry(ds)?.tier ?? 1) === 1;
    const dss = Object.keys(rank?.ds ?? {}).filter(keep);
    const rows = await Promise.all(dss.map(async (ds): Promise<Row | undefined> => {
      const m = await loadManifest(boot.root, boot.datasets, ds).catch(() => undefined);
      const e = m?.cubes[`${ds}.nta.2020`];
      const p = e && e.unit === "count" ? (e.series.nominal ?? Object.values(e.series)[0]) : undefined;
      if (!e || !p) return undefined;
      const [cids, c] = await Promise.all([loadIds(e.ids), loadCube(p)]);
      const pos = ids.map((x) => cids.indexOf(x)).filter((i) => i >= 0);
      if (!pos.length) return undefined;
      const years = c.years.map((y) => y.year).filter((y) => y >= start - 2);
      const scale = e.scale ?? 1;
      const place = years.map((y) => pos.reduce((a, i) => a + (at(c, y, i) ?? 0), 0) * scale);
      const city = years.map((y) => { const v = c.years.find((x) => x.year === y)!.value; let n = 0; for (const x of v) if (x !== NO_VALUE) n += x; return n * scale || null; });
      const full = years.filter((y, i) => y < now && city[i] != null);
      const r = full.length ? moved(ds, { years, place, city }, start, full[full.length - 1]!) : undefined;
      if (!r) return undefined;
      const span = years.map((y, i) => [y, i] as const).filter(([y]) => y >= r.from && y <= r.to);
      return { ...r, place: span.map(([, i]) => place[i]!), city: span.map(([, i]) => city[i]!), placed: placementWords(m?.quality, r.from, r.to, LAYER_INFO[ds as LayerId]?.name ?? ds) };
    }));
    const top = mostMoved(rows) as Row[];
    // Rent: the neighborhood's typical tract against the city's, each year the ACS 5-year has.
    let rent: Row | undefined;
    const rm = await loadManifest(boot.root, boot.datasets, "rent");
    const re = rm?.cubes["acs5.tract.2020"], rp = re?.series["real-all"];
    if (re && rp) {
      const [tids, rc] = await Promise.all([loadIds(re.ids), loadCube(rp)]);
      const mine = new Set(tids.map((t, i) => (ids.includes(places.tract[t]?.[1] ?? "") ? i : -1)).filter((i) => i >= 0));
      const ys = rc.years.map((y) => y.year).filter((y) => y >= start);
      const pl: (number | null)[] = [], ci: (number | null)[] = [];
      let capped = 0;
      for (const y of ys) {
        const all: number[] = [], here: number[] = [];
        const yf = rc.years.find((x) => x.year === y)!.flags;
        tids.forEach((_, i) => { const v = at(rc, y, i); if (v == null) return; all.push(v * (re.scale ?? 1)); if (mine.has(i)) { here.push(v * (re.scale ?? 1)); if (y === ys[ys.length - 1] && yf[i]! & CubeFlag.topCoded) capped++; } });
        pl.push(here.length ? medianOf(here) : null);
        ci.push(all.length ? medianOf(all) : null);
      }
      const p0 = pl[0], p1 = pl[pl.length - 1], c0 = ci[0], c1 = ci[ci.length - 1];
      if (ys.length >= 2 && p0 && p1 && c0 && c1) {
        rent = { ds: "rent", from: ys[0]!, to: ys[ys.length - 1]!, p0, p1, c0, c1, pc: (p1 / p0 - 1) * 100, cc: (c1 / c0 - 1) * 100, rel: (p1 / p0) / (c1 / c0), place: pl, city: ci, rent: true, capped: capped * 2 >= mine.size };
        const per = re.periods ?? {};
        return { rows: top, rent, considered: rows.filter(Boolean).length, start, rentFrom: per[String(rent.from)] ?? String(rent.from), rentTo: per[String(rent.to)] ?? String(rent.to) };
      }
    }
    return { rows: top, rent, considered: rows.filter(Boolean).length, start, rentFrom: "", rentTo: "" };
  }, [id, from, !!places]).data;
  const name = places?.nta[ids[0]!]?.[0]?.replace(/\s*\(.*\)$/, "") ?? ids[0]!;
  const dsName = (ds: string) => (ds === "rent" ? msg.pl_change_rent() : LAYER_INFO[ds as LayerId]?.name ?? ds);
  const go = (ds: string) => nav({ layers: [ds as LayerId, "boro"], sel: ids.map((x) => `nta:${x}`), level: "nta", lens: ds === "rent" ? "change" : undefined, rank: undefined, steps: [], query: undefined }, { push: true });
  const lead = d?.rows[0];
  const all = d ? [...(d.rent ? [d.rent] : []), ...d.rows] : [];
  return (
    <Answer
      label={msg.pl_change_label({ name, year: String(d?.start ?? from ?? "") })}
      kick={d ? msg.pl_change_kick({ n: String(all.length), name }) : msg.pl_change_kick_loading({ name })}
      headline={d && (d.rent || lead) ? (() => {
        const rent = d.rent ? { name, p0: usd(d.rent.p0), p1: usd(d.rent.p1), pc: pc(d.rent.pc), cc: pc(d.rent.cc) } : undefined;
        const moved = lead ? { ds: lowerName(dsName(lead.ds)), a: num(lead.p0), b: num(lead.p1), lpc: pc(lead.pc), lcc: pc(lead.cc) } : undefined;
        return rent && moved ? msg.pl_change_headline_both({ ...rent, ...moved }) : rent ? msg.pl_change_headline_rent(rent) : msg.pl_change_headline_most({ name, ...moved! });
      })() : msg.pl_change_how({ name })}
      lede={d === undefined ? msg.pl_change_loading() : !all.length ? msg.pl_change_none()
        : <>{all.filter((x) => x.placed).map((x) => <strong key={x.ds}>{x.placed} </strong>)}{msg.pl_change_lede({ n: String(d.considered) })}{d.rent ? ` ${msg.pl_change_lede_rent({ from: d.rentFrom, to: d.rentTo })}` : ""}</>}
      note={d ? msg.pl_change_note() : undefined}
      next={ask ? [
        { label: msg.pl_change_next_all({ name }), go: () => nav({ sel: ids.map((x) => `nta:${x}`), query: { op: "profile", entities: [{ kind: "nta", id: ids[0]! }], measures: [{ preset: "all" }], time: { kind: "latest" }, norm: { kind: "per", denominator: "homes" } } }, { push: true }) },
        { label: msg.pl_gent_label(), go: () => ask("which neighborhoods are gentrifying") },
      ] : undefined}
    >
      {all.length ? (
        <ol {...stylex.props(s.rows)}>
          {all.map((r, i) => {
            const k = r.p0 / r.c0;
            return (
              <li key={r.ds}>
                <button type="button" onClick={() => go(r.ds)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: COLS }}>
                  <span {...stylex.props(s.name, i === 0 && s.strong, st.span)}>{!r.rent && d && r.from !== d.start ? msg.pl_change_from({ name: dsName(r.ds), year: String(r.from) }) : dsName(r.ds)}</span>
                  <span {...stylex.props(s.sub)}>{r.rent ? (r.capped ? msg.pl_change_rent_capped({ a: usd(r.p0), b: usd(r.p1) }) : `${usd(r.p0)} → ${usd(r.p1)}`) : msg.pl_change_a_year({ a: num(r.p0), b: num(r.p1) })}</span>
                  <Spark values={r.place} typical={r.city.map((v) => (v == null ? null : v * k))} />
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{pc(r.pc)}</span>
                    <span {...stylex.props(s.sub, st.end)}>{msg.pl_change_city({ pc: pc(r.cc) })}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
    </Answer>
  );
}
