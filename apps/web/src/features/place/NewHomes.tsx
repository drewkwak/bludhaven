// "Where are new apartments being built?" (usefulness Q24): neighborhoods by net new apartments over
// the last five full years, from City Planning's Housing Database (class A units proposed minus those
// that were there, so demolitions count against). Market-rate and affordable alike. Each row has the
// new homes per 1,000 existing beside. Rows map the neighborhood.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type Cube, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { projectName, projectStage, signed16, type HousingFile, type HousingRow } from "../../lib/projects";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, num, Rail, s } from "./Answer";
import { titleCase } from "./failing";
import { WorthKnowing } from "./WorthKnowing";

const DS = "housing-database-project-level";
const SHOWN = 12;
const YEARS = 5;
const COLS = "20px minmax(0,1fr) 112px";
const PROJECTS_SHOWN = 8;
const PCOLS = "minmax(0,1fr) 72px";
const st = stylex.create({ h: { margin: "14px 0 4px" }, wrap: { whiteSpace: "normal" } });
const homes = (n: number) => `${count(n)} ${n === 1 ? "home" : "homes"}`;
const val = (c: Cube, year: number, i: number, scale: number, signed = false) => { const v = c.years.find((y) => y.year === year)?.value[i]; return v == null || v === NO_VALUE ? 0 : (signed ? signed16(v) : v) * scale; };

export function NewHomes({ boot, places, nav, ask }: { boot: Boot; places: Places | undefined; nav: Nav; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const [m, pm] = await Promise.all([loadManifest(boot.root, boot.datasets, DS), loadManifest(boot.root, boot.datasets, "pluto")]);
    // Units added minus units removed when the build has them (each ≥ 0, so demolitions count against);
    // else the older net_units sum, read as signed; else new-building jobs, counted.
    const add = m?.cubes[`${DS}.nta.2020.units_added`], rem = m?.cubes[`${DS}.nta.2020.units_removed`];
    const units = add ?? m?.cubes[`${DS}.nta.2020.net_units`];
    const e = units ?? m?.cubes[`${DS}.nta.2020.new-building`];
    const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
    if (!e || !path) return null;
    const rp = add && rem ? rem.series.nominal ?? Object.values(rem.series)[0] : undefined;
    const [ids, c, rc] = await Promise.all([loadIds(e.ids), loadCube(path), rp ? loadCube(rp) : null]);
    const now = new Date().getFullYear();
    const full = c.years.map((y) => y.year).filter((y) => y < now);
    const win = full.slice(-YEARS);
    const he = pm?.cubes["pluto.nta.2020.units_res"], hp = he && (he.series.nominal ?? Object.values(he.series)[0]);
    const homes = he && hp ? { ids: await loadIds(he.ids), c: await loadCube(hp), scale: he.scale ?? 1 } : undefined;
    const hy = homes?.c.years[homes.c.years.length - 1]?.year;
    const rows = ids.flatMap((id, i) => {
      if (!places?.nta[id]) return [];
      const n = win.reduce((a, y) => a + val(c, y, i, e.scale ?? 1, !add && !!units) - (rc && rem ? val(rc, y, i, rem.scale ?? 1) : 0), 0);
      const h = homes && hy != null ? val(homes.c, hy, homes.ids.indexOf(id), homes.scale) : 0;
      return n > 0 ? [{ id, n, per: h >= 500 ? (n * 1000) / h : null }] : [];
    }).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
    const city = rows.reduce((a, r) => a + r.n, 0);
    return { rows, units: !!units, from: win[0]!, to: win[win.length - 1]!, city, scale: railScale(rows.map((r) => r.n)) };
  }, [!!places]).data;
  // The projects behind the counts: the projects set's largest housing projects, named from HPD.
  const hf = useAsync(async () => {
    if (!d) return null;
    const m = await loadManifest(boot.root, boot.datasets, "projects");
    return m?.files?.housing ? pubJson<HousingFile>(m.files.housing).catch(() => null) : null;
  }, [!!d]).data;
  const biggest = (id: string): HousingRow | undefined => hf?.nta[id]?.top.find((p) => (p[5] ?? 0) > 0);
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) => nav({ layers: [DS as LayerId, "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined }, { push: true });
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  const what = d?.units ? "net new apartments" : "new-building jobs";
  return (
    <Answer
      label="Where new apartments are built"
      kick={`Rank · ${what} · neighborhoods${d ? ` · ${d.from}–${d.to}` : ""}`}
      headline={top && d ? <>{name(top.id)} added the most {what} from {d.from} to {d.to}: {count(Math.round(top.n))}{d.city ? `, ${Math.round((top.n / d.city) * 100)}% of the city's ${count(Math.round(d.city))}` : ""}{top.per != null ? `, or ${num(top.per)} for every 1,000 homes already there` : ""}.</> : "Where new apartments are being built"}
      lede={d === undefined ? "Reading City Planning's Housing Database…" : d === null ? "The Housing Database isn't published yet."
        : d.units ? `Class A apartments each job proposes minus those that were there, summed by neighborhood over ${d.from}–${d.to}, so a demolition counts against. Market-rate and affordable alike. Each rail is every neighborhood with new homes: the notch is the median.`
        : `New-building jobs in City Planning's Housing Database, ${d.from}–${d.to}, by neighborhood: a count of buildings, not apartments, until the next data build adds unit counts.`}
      note={d ? `A job counts in the year City Planning dates it; some are permitted but not yet finished, and a few never are.${hf ? " Projects are named where HPD's affordable housing production list has the lot; the rest go by address. Affordable homes are HPD's count for that lot." : " Affordable housing starts are their own dataset."}` : undefined}
      next={top && ask ? [
        { label: `Map ${name(top.id)}`, go: () => go(top.id) },
        { label: "Gentrifying neighborhoods", go: () => ask("which neighborhoods are gentrifying") },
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
                    <span {...stylex.props(s.sub)}>{places?.nta[r.id]?.[1]}{r.per != null ? ` · ${num(r.per)} per 1,000 homes` : ""}</span>
                    {biggest(r.id) ? <span {...stylex.props(s.sub, st.wrap)}>Largest: {titleCase(projectName(biggest(r.id)!))}, {homes(biggest(r.id)![5]!)}</span> : null}
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{count(Math.round(r.n))}</span>
                    <Rail scale={d.scale} value={r.n} strong={i === 0} title={`${count(Math.round(r.n))} ${what}`} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {hf?.city.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>Largest projects citywide since {hf.since}</p>
              <ol {...stylex.props(s.rows)}>
                {hf.city.filter((p) => (p[5] ?? 0) > 0).slice(0, PROJECTS_SHOWN).map((p, i) => <Project key={`${p[2]}|${p[7]}|${i}`} p={p} nta={p[9] ? name(p[9]) : undefined} strong={i === 0} />)}
              </ol>
            </>
          ) : null}
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set([DS, `${DS}.new-building`])} lead={`Also true of ${name(top.id)}:`} /> : null}
        </>
      ) : null}
    </Answer>
  );
}

/** One housing project: its name or address, neighborhood and stage, and net new homes with HPD's affordable count. */
function Project({ p, nta, strong }: { p: HousingRow; nta: string | undefined; strong: boolean }) {
  const body = (
    <>
      <span {...stylex.props(s.who)}>
        <span {...stylex.props(s.name, strong && s.strong)}>{titleCase(projectName(p))}</span>
        <span {...stylex.props(s.sub, st.wrap)}>{[p[0] && p[1] ? titleCase(p[1]) : null, nta, projectStage(p), p[10] ? `${count(p[10])} affordable` : null].filter(Boolean).join(" · ")}</span>
      </span>
      <span {...stylex.props(s.val, strong && s.strong)}>{count(p[5] ?? 0)}</span>
    </>
  );
  return <li>{p[2] ? <a href={`/b/${p[2]}`} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: PCOLS }}>{body}</a> : <div {...stylex.props(s.row)} style={{ gridTemplateColumns: PCOLS }}>{body}</div>}</li>;
}
