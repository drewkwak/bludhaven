// "What sort of crimes in Bed-Stuy?" (Andrew, Nov 30): crimes reported to NYPD in the place by
// offense type, the last full year against the year before, most first. Each row colors the map by
// that offense; murders also open as dots. The neighborhood named, its borough's, or the city's.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type Cube, type EntityRef, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import type { Category } from "../../lib/eventFrame";
import { lastFullYear } from "../../lib/nightNoise";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";

const COLS = "minmax(0,1fr) 72px 56px";
const pc = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`;
const st = stylex.create({ end: { textAlign: "end" } });

/** The neighborhoods a place covers (a borough is its neighborhoods), or undefined for the city. */
export function ntasOf(at: readonly EntityRef[], places: Places | undefined): string[] | undefined {
  const e = at[0];
  if (!e || e.kind === "city") return undefined;
  if (e.kind === "nta") return at.map((x) => x.id);
  if (e.kind === "borough" && places) {
    const name = places.borough[e.id]?.[0];
    return Object.entries(places.nta)
      .filter(([, v]) => v[1] === name)
      .map(([k]) => k);
  }
  return undefined;
}

/** The place's name for a sentence: "Bedford-Stuyvesant", "Brooklyn", "the city". */
export function placeName(at: readonly EntityRef[], places: Places | undefined): string {
  const e = at[0];
  if (!e || e.kind === "city") return "the city";
  if (e.kind === "borough") return places?.borough[e.id]?.[0] ?? e.id;
  const ns = at.map((x) => places?.nta[x.id]?.[0] ?? x.id);
  const base = ns[0]!.replace(/\s*\(.*\)$/, "");
  return ns.every((n) => n.startsWith(base)) ? base : ns.join(" and ");
}

const sum = (c: Cube, year: number, pos: number[] | null, scale: number) => {
  const v = c.years.find((y) => y.year === year)?.value;
  if (!v) return 0;
  let n = 0;
  if (pos)
    for (const i of pos) {
      const x = v[i];
      if (x != null && x !== NO_VALUE) n += x;
    }
  else for (const x of v) if (x !== NO_VALUE) n += x;
  // Counts are whole: the flood cap can leave a fraction in a cell.
  return Math.round(n * scale);
};

export function CrimeKinds({
  at,
  boot,
  places,
  nav,
  ask,
}: {
  at: EntityRef[];
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const ntas = ntasOf(at, places);
  const name = placeName(at, places);
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "crimetypes");
    if (!m) return null;
    const cats = ((m.headline as { categories?: Category[] } | undefined)?.categories ?? []).filter(
      (c) => c.key !== "other",
    );
    const head = m.cubes["crimetypes.nta.2020"];
    if (!head || !cats.length) return null;
    const ids = await loadIds(head.ids);
    const pos = ntas ? ntas.map((x) => ids.indexOf(x)).filter((i) => i >= 0) : null;
    if (pos && !pos.length) return null;
    const rows = await Promise.all(
      cats.map(async (c) => {
        const e = m.cubes[`crimetypes.nta.2020.${c.key}`];
        const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
        if (!e || !path) return undefined;
        const cube = await loadCube(path);
        const years = cube.years.map((y) => y.year);
        const last = lastFullYear(years, e.periods);
        if (last == null) return undefined;
        return {
          key: c.key,
          label: c.label,
          last,
          now: sum(cube, last, pos, e.scale ?? 1),
          prev: sum(cube, last - 1, pos, e.scale ?? 1),
        };
      }),
    );
    // Murders counted the way the murder map counts them (one per incident in the violence set), so
    // "9 were murders" here and "10 in 2025" on the map never disagree (QA-247).
    const v = boot.root.datasets.violence ? await import("./Violence").then((x) => x.violenceIn(boot, "murder", ntas)).catch(() => null) : null;
    const inYear = (y: number) => v!.rows.filter((r) => r.m.startsWith(`${y}-`)).length;
    for (const r of rows) if (r && r.key === "murder" && v) Object.assign(r, { now: inYear(r.last), prev: inYear(r.last - 1) });
    const ok = rows.filter((r): r is NonNullable<typeof r> => !!r && r.now + r.prev > 0).sort((a, b) => b.now - a.now);
    return ok.length ? { rows: ok, last: ok[0]!.last, total: ok.reduce((n, r) => n + r.now, 0) } : null;
  }, [ntas?.join(), "crimetypes"]).data;
  const top = d?.rows.slice(0, 3) ?? [];
  const murders = d?.rows.find((r) => r.key === "murder");
  const sel = ntas && at[0]?.kind === "nta" ? ntas.map((x) => `nta:${x}`) : [];
  const go = (key: string) =>
    nav(
      {
        layers: ["crimetypes" as LayerId, "boro"],
        cat: key,
        sel,
        level: "nta",
        rank: undefined,
        steps: [],
        query: undefined,
      },
      { push: true },
    );
  const list = (xs: typeof top) =>
    xs
      .map((r, i) => `${i === xs.length - 1 && i ? "and " : ""}${r.label.toLowerCase()} (${count(r.now)})`)
      .join(xs.length > 2 ? ", " : " ");
  return (
    <Answer
      label={`Kinds of crime in ${name}`}
      kick={`Records · crimes reported to NYPD by type · ${name}`}
      headline={
        d ? (
          <>
            The crimes reported most in {name} in {d.last} were {list(top)}.
          </>
        ) : (
          `Kinds of crime in ${name}`
        )
      }
      lede={
        d === undefined ? (
          "Reading NYPD's complaints by type…"
        ) : d === null ? (
          `Crimes by type aren't published for ${name} yet.`
        ) : (
          <>
            {count(d.total)} crimes reported to NYPD in {name} in {d.last}, by NYPD's offense type, with the change from{" "}
            {d.last - 1}.
            {murders ? ` ${murders.now === 1 ? "One was a murder" : `${count(murders.now)} were murders`}.` : ""} Click
            a type to map it.
          </>
        )
      }
      note={
        d
          ? "Complaints NYPD recorded, by where its published location puts them. NYPD leaves some complaints without a location (most often sex crimes), and those aren't counted here. A rise can be more reporting as well as more crime."
          : undefined
      }
      next={
        ask
          ? [
              { label: `Where were the murders in ${name}?`, go: () => ask(`where did the murders happen in ${name}`) },
              { label: `Is crime going up in ${name}?`, go: () => ask(`is crime going up in ${name}`) },
            ]
          : undefined
      }
    >
      {d ? (
        <ol aria-label="Crimes by type" {...stylex.props(s.rows)}>
          {d.rows.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => go(r.key)}
                {...stylex.props(s.row, s.button)}
                style={{ gridTemplateColumns: COLS }}
              >
                <span {...stylex.props(s.name)}>{r.label}</span>
                <span {...stylex.props(s.val)}>{count(r.now)}</span>
                <span {...stylex.props(s.sub, st.end)}>{r.prev ? pc((r.now / r.prev - 1) * 100) : ""}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
