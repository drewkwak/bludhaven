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
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const DS = "housing-database-project-level";
const SHOWN = 12;
const YEARS = 5;
const COLS = "20px minmax(0,1fr) 112px";
const PROJECTS_SHOWN = 8;
const PCOLS = "minmax(0,1fr) 72px";
const st = stylex.create({ h: { margin: "14px 0 4px" }, wrap: { whiteSpace: "normal" } });
const homes = (n: number) => msg.pl2_homes({ count: n, n: count(n) });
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
  const what = msg.pl2_nh_what({ units: d?.units ? "yes" : "no" });
  return (
    <Answer
      label={msg.pl2_nh_label()}
      kick={d ? msg.pl2_nh_kick_years({ what, from: String(d.from), to: String(d.to) }) : msg.pl2_nh_kick({ what })}
      headline={top && d ? msg.pl2_nh_headline({ name: name(top.id), what, from: String(d.from), to: String(d.to), n: count(Math.round(top.n)), ofCity: d.city ? "yes" : "no", share: String(d.city ? Math.round((top.n / d.city) * 100) : 0), city: count(Math.round(d.city)), perHome: top.per != null ? "yes" : "no", per: top.per != null ? num(top.per) : "" }) : msg.pl2_nh_title()}
      lede={d === undefined ? msg.pl2_nh_reading() : d === null ? msg.pl2_nh_unpublished()
        : d.units ? msg.pl2_nh_lede_units({ from: String(d.from), to: String(d.to) })
        : msg.pl2_nh_lede_jobs({ from: String(d.from), to: String(d.to) })}
      note={d ? [msg.pl2_nh_note(), ...(hf ? [msg.pl2_nh_note_hpd()] : [])].join(" ") : undefined}
      next={top && ask ? [
        { label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) },
        { label: msg.pl2_nh_gentrifying(), go: () => ask("which neighborhoods are gentrifying") },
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
                    <span {...stylex.props(s.sub)}>{places?.nta[r.id]?.[1]}{r.per != null ? ` · ${msg.pl2_nh_per({ per: num(r.per) })}` : ""}</span>
                    {biggest(r.id) ? <span {...stylex.props(s.sub, st.wrap)}>{msg.pl2_nh_largest({ name: titleCase(projectName(biggest(r.id)!)), homes: homes(biggest(r.id)![5]!) })}</span> : null}
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{count(Math.round(r.n))}</span>
                    <Rail scale={d.scale} value={r.n} strong={i === 0} title={msg.pl2_nh_rail({ n: count(Math.round(r.n)), what })} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {hf?.city.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>{msg.pl2_nh_projects({ since: String(hf.since) })}</p>
              <ol {...stylex.props(s.rows)}>
                {hf.city.filter((p) => (p[5] ?? 0) > 0).slice(0, PROJECTS_SHOWN).map((p, i) => <Project key={`${p[2]}|${p[7]}|${i}`} p={p} nta={p[9] ? name(p[9]) : undefined} strong={i === 0} />)}
              </ol>
            </>
          ) : null}
          {top ? <WorthKnowing level="nta" id={top.id} name={name(top.id)} boot={boot} nav={nav} skip={new Set([DS, `${DS}.new-building`])} lead={msg.pl2_also_true_of({ name: name(top.id) })} /> : null}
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
        <span {...stylex.props(s.sub, st.wrap)}>{[p[0] && p[1] ? titleCase(p[1]) : null, nta, projectStage(p), p[10] ? msg.pl2_nh_affordable({ n: count(p[10]) }) : null].filter(Boolean).join(" · ")}</span>
      </span>
      <span {...stylex.props(s.val, strong && s.strong)}>{count(p[5] ?? 0)}</span>
    </>
  );
  return <li>{p[2] ? <a href={localHref(`/b/${p[2]}`)} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: PCOLS }}>{body}</a> : <div {...stylex.props(s.row)} style={{ gridTemplateColumns: PCOLS }}>{body}</div>}</li>;
}
