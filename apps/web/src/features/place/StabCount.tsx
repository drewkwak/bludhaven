// "How many rent-stabilized apartments are in the Bronx": stabilized units on the latest tax bills
// (the rentstab neighborhood cube), summed over the place asked (city, a borough or neighborhoods),
// with the change since the first bills on file and the neighborhoods holding the most. Rows map the
// neighborhood.
import * as stylex from "@stylexjs/stylex";
import { count, NO_VALUE, type EntityRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadCube, loadIds, loadManifest, useAsync, type Places } from "../../lib/data";
import { stabScope } from "../../lib/stabilized";
import { railScale } from "../../lib/rail";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";
import { listSep } from "../../lib/andList";

const SHOWN = 10;
const COLS = "20px minmax(0,1fr) 112px";
const pc = (v: number) => `${Math.round(v * 100)}%`;

type Row = { id: string; first: number; last: number };

const sum = (rows: Row[], k: "first" | "last") => rows.reduce((a, r) => a + r[k], 0);

function placeName(at: EntityRef[], places: Places | undefined): string {
  const e = at[0];
  if (e?.kind === "borough" && e.id === "36005") return msg.pl2_sc_the_bronx();
  if (e?.kind === "borough") return places?.borough[e.id]?.[0] ?? e.id;
  if (e?.kind === "nta") {
    // "Harlem (North)" and "Harlem (South)" are the Harlem asked for.
    const names = at.map((x) => places?.nta[x.id]?.[0] ?? x.id);
    const base = new Set(names.map((n) => n.replace(/\s*\(.*\)$/, "")));
    const [one] = [...base];
    return base.size === 1 && names.length > 1 && one ? one : names.join(listSep());
  }
  return msg.pl2_sc_city();
}

type Data = {
  rows: Row[];
  from: number;
  to: number;
  city: number;
  caveat?: string;
  scale: ReturnType<typeof railScale>;
};

/** The line under the count: the change since the first bills, and the city share for a part of it. */
function ledeOf(d: Data, total: number, wholeCity: boolean): string {
  const change = total - sum(d.rows, "first");
  let dir = "same";
  if (change < 0) dir = "down";
  if (change > 0) dir = "up";
  return msg.pl2_sc_lede({
    dir,
    change: count(Math.abs(change)),
    from: String(d.from),
    city: wholeCity ? "yes" : "no",
    share: pc(total / (d.city || 1)),
    all: count(d.city),
  });
}

function texts(d: Data | null | undefined, at: EntityRef[], places: Places | undefined) {
  const total = d ? sum(d.rows, "last") : 0;
  if (d === undefined) return { total, headline: msg.pl2_sc_label(), lede: msg.pl2_sl_reading() };
  if (d === null || total <= 0) return { total, headline: msg.pl2_sc_label(), lede: msg.pl2_sl_unpublished() };
  const wholeCity = !at.length || at[0]?.kind === "city";
  return {
    total,
    headline: msg.pl2_sc_headline({ place: placeName(at, places), n: count(total), year: String(d.to) }),
    lede: ledeOf(d, total, wholeCity),
  };
}

async function loadCounts(boot: Boot, at: EntityRef[]): Promise<Data | null> {
  const m = await loadManifest(boot.root, boot.datasets, "rentstab");
  const e = m?.cubes["rentstab.nta.2020"];
  const path = e && (e.series.nominal ?? Object.values(e.series)[0]);
  if (!e || !path) return null;
  const [ids, cube] = await Promise.all([loadIds(e.ids), loadCube(path)]);
  const a = cube.years[0],
    b = cube.years[cube.years.length - 1];
  if (!a || !b) return null;
  const v = (y: typeof a, i: number) => (y.value[i] === NO_VALUE ? 0 : (y.value[i] ?? 0) * (e.scale ?? 1));
  const all: Row[] = ids.map((id, i) => ({ id, first: v(a, i), last: v(b, i) }));
  const keep = new Set(stabScope(ids, at));
  const rows = all.filter((r) => keep.has(r.id)).sort((x, y) => y.last - x.last);
  return {
    rows,
    from: a.year,
    to: b.year,
    city: sum(all, "last"),
    caveat: (m.headline as { caveat?: string } | undefined)?.caveat,
    scale: railScale(rows.map((r) => r.last)),
  };
}

export function StabCount({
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
  const d = useAsync(() => loadCounts(boot, at), [at.map((x) => `${x.kind}:${x.id}`).join()]).data;
  const name = (id: string) => places?.nta[id]?.[0] ?? id;
  const go = (id: string) =>
    nav(
      { layers: ["rentstab", "boro"], sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined },
      { push: true },
    );
  const t = texts(d, at, places);
  const shown = d?.rows.filter((r) => r.last > 0).slice(0, SHOWN) ?? [];
  const top = shown.length > 1 ? shown[0] : undefined;
  const next = ask
    ? [
        ...(top ? [{ label: msg.pl2_map_place({ name: name(top.id) }), go: () => go(top.id) }] : []),
        { label: msg.pl2_sl_label(), go: () => ask("where are rent stabilized apartments disappearing") },
      ]
    : undefined;
  return (
    <Answer
      label={msg.pl2_sc_label()}
      kick={d ? msg.pl2_sc_kick({ year: String(d.to) }) : msg.pl2_sc_label()}
      headline={t.headline}
      lede={t.lede}
      note={d ? (d.caveat ?? msg.pl2_sl_note()) : undefined}
      next={next}
    >
      {top && d ? (
        <>
          <p {...stylex.props(s.kick)}>{msg.pl2_sc_most()}</p>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => go(r.id)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>{name(r.id)}</span>
                    <span {...stylex.props(s.sub)}>
                      {msg.pl2_sc_row({ from: String(d.from), first: count(r.first) })}
                    </span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>{count(r.last)}</span>
                    <Rail
                      scale={d.scale}
                      value={r.last}
                      strong={i === 0}
                      title={msg.pl2_sc_rail({ n: count(r.last), year: String(d.to) })}
                    />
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
