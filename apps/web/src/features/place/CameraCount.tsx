// "How many license plate readers are in Bushwick?", "Flock cameras near 350 5th Ave" (the alpr
// set): how many readers volunteers have mapped in a place or within walking distance of an
// address, who runs them, and the nearest ones with their OpenStreetMap pages. Citywide, the
// neighborhoods with the most. The set is community-mapped and incomplete, and the answer says so.
import { useEffect } from "react";
import * as stylex from "@stylexjs/stylex";
import type { EntityRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { geocode, parseQuestion } from "../../lib/parse";
import { addressesIn } from "../../lib/addresses";
import {
  asksAllCameras,
  asksFlock,
  camerasNear,
  compass,
  countsIn,
  makersOf,
  operatorColors,
  osmUrl,
  tally,
  topNtas,
  type CameraSet,
} from "../../lib/cameras";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";

/** Within this distance of an address: about five minutes' walk. */
export const NEAR_M = 400;
const SHOWN = 8;
const COLS = "minmax(0,1fr) 64px";
const c = stylex.create({
  dot: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    marginInlineEnd: "8px",
    flexShrink: 0,
  },
  op: { display: "flex", alignItems: "center", minWidth: 0 },
  end: { textAlign: "end" },
  h: { margin: "14px 0 4px" },
});

type Where =
  | { kind: "address"; name: string; at: [number, number] }
  | { kind: "tract" | "nta" | "zip" | "borough"; name: string; ids: string[] }
  | { kind: "city" };

export function CameraCount({
  at: given,
  q = "",
  boot,
  places,
  nav,
  ask,
}: {
  at?: EntityRef;
  q?: string;
  boot: Boot;
  places: Places | undefined;
  nav?: Nav;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "alpr");
    if (!m?.files?.set) return null;
    const set = await pubJson<CameraSet>(m.files.set);
    const addr = addressesIn(q)[0];
    const geo = addr ? await geocode(addr) : undefined;
    let where: Where = { kind: "city" };
    if (geo) where = { kind: "address", name: geo.name, at: geo.center };
    else if (
      given &&
      (given.kind === "nta" || given.kind === "tract" || given.kind === "zip" || given.kind === "borough")
    )
      where = { kind: given.kind, name: nameOf(given.kind, given.id, places), ids: given.id.split("+") };
    else if (places) {
      const p = parseQuestion(q, places).place;
      if (p && (p.kind === "nta" || p.kind === "tract" || p.kind === "borough"))
        where = { kind: p.kind, name: p.name, ids: p.id.split("+") };
    }
    return { set, where };
  }, [q, given?.kind, given?.id, !!places]).data;

  // Frame the place asked about: the map dims the rest of the city and fits the place.
  const w = d?.where;
  const focusKey = w && (w.kind === "nta" || w.kind === "borough") ? `${w.kind}:${w.ids.join("+")}` : undefined;
  useEffect(() => {
    if (focusKey && nav) nav({ focus: focusKey, ...(q ? { q } : {}) }, { push: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  const kick = "Count · license-plate readers";
  if (d === undefined) return <Answer label="License-plate readers" kick={kick} lede="Reading the map of readers…" />;
  if (d === null)
    return (
      <Answer label="License-plate readers" kick={kick} lede="The license-plate reader map isn't published yet." />
    );
  const { set, where } = d;
  const colors = operatorColors(set.operators);
  const near = where.kind === "address" ? camerasNear(set, where.at, NEAR_M) : undefined;
  const by = near
    ? tally(
        set,
        near.map((x) => x.row),
      )
    : where.kind === "city"
      ? (set.city?.nyc ?? tally(set, set.cameras))
      : where.kind !== "address"
        ? (countsIn(set, where.kind, where.ids) ?? [])
        : [];
  const n = by.reduce((a, b) => a + b, 0);
  const place =
    where.kind === "address"
      ? `within ${NEAR_M} m of ${where.name}`
      : where.kind === "city"
        ? "in New York City"
        : `in ${where.name}`;
  const top = where.kind === "city" && set.nta && places ? topNtas(set.nta, places) : [];
  // Who made them, where the rows are at hand: citywide and near an address. Places are counted by
  // operator only (the set's per-place counts), so a Flock count there says so.
  const rows = near ? near.map((x) => x.row) : where.kind === "city" ? set.cameras : undefined;
  const makers = rows ? makersOf(set, rows) : [];
  const flock = asksFlock(q);
  const nFlock = makers.find((m) => /flock/i.test(m.name))?.n ?? 0;
  const wider = asksAllCameras(q)
    ? " Only license-plate readers are mapped here, not other surveillance or security cameras."
    : "";
  const credit = (
    <>
      Community-mapped: volunteers on OpenStreetMap, much of it the DeFlock project, add readers as they find them. Not
      complete, so a place with none may have readers nobody has mapped, and the city publishes no list of its own. Map
      data{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(s.link)}>
        {set.attribution}
      </a>
      , {set.licence}, as of {set.as_of.openstreetmap}.
    </>
  );
  return (
    <Answer
      label="License-plate readers"
      kick={`${kick} · ${where.kind === "city" ? "New York City" : where.name}`}
      headline={
        flock && rows ? (
          <>
            {nFlock.toLocaleString("en-US")} Flock Safety {nFlock === 1 ? "camera" : "cameras"} mapped {place}
          </>
        ) : (
          <>
            {n.toLocaleString("en-US")} license-plate {n === 1 ? "reader" : "readers"} mapped {place}
          </>
        )
      }
      lede={
        (flock && rows
          ? `Of ${n.toLocaleString("en-US")} license-plate readers mapped ${place}, by every maker. Flock is one maker; below, who runs them and who made them.`
          : flock
            ? `Flock is one maker of these. Makers are counted citywide and near an address; here, by who runs them.`
            : n === 0
              ? "None mapped here yet. That is not the same as none here."
              : "By who runs them. The map shows each one, the way it faces from street zoom, and its OpenStreetMap page.") +
        wider
      }
      note={credit}
      next={
        ask
          ? [
              ...(where.kind !== "city"
                ? [{ label: "Citywide", go: () => ask("how many license plate readers are in New York City") }]
                : []),
              ...(where.kind === "city" && top[0]
                ? [
                    {
                      label: `In ${top[0].name}`,
                      go: () => ask(`how many license plate readers are in ${top[0]!.name}`),
                    },
                  ]
                : []),
            ]
          : undefined
      }
    >
      {n ? (
        <ul {...stylex.props(s.rows)}>
          {set.operators.map((o, i) =>
            by[i] ? (
              <li key={o} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(c.op)}>
                  <i aria-hidden="true" {...stylex.props(c.dot)} style={{ backgroundColor: colors[i] }} />
                  {o}
                </span>
                <span {...stylex.props(s.n, c.end)}>{by[i]!.toLocaleString("en-US")}</span>
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
      {makers.length ? (
        <>
          <p {...stylex.props(s.kick, c.h)}>Made by</p>
          <ul {...stylex.props(s.rows)}>
            {makers.slice(0, SHOWN).map((m) => (
              <li key={m.name} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(flock && /flock/i.test(m.name) ? s.strong : c.op)}>{m.name}</span>
                <span {...stylex.props(s.n, c.end)}>{m.n.toLocaleString("en-US")}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {near?.length ? (
        <>
          <p {...stylex.props(s.kick, c.h)}>Nearest</p>
          <ul {...stylex.props(s.rows)}>
            {near.slice(0, SHOWN).map(({ row, m }) => (
              <li key={row[5]} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.who)}>
                  <a href={osmUrl(row[5])} target="_blank" rel="noreferrer" {...stylex.props(s.link)}>
                    {set.operators[row[3]]}, {set.makers[row[4]] ?? "maker not recorded"}
                  </a>
                  <span {...stylex.props(s.n)}>
                    {row[2] == null ? "Way it faces not recorded" : `Faces ${compass(row[2])}`}
                  </span>
                </span>
                <span {...stylex.props(s.n, c.end)}>{Math.round(m)} m</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {top.length ? (
        <>
          <p {...stylex.props(s.kick, c.h)}>Most mapped</p>
          <ul {...stylex.props(s.rows)}>
            {top.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={ask ? () => ask(`how many license plate readers are in ${t.name}`) : undefined}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span>{t.name}</span>
                  <span {...stylex.props(s.n, c.end)}>{t.n.toLocaleString("en-US")}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Answer>
  );
}

function nameOf(kind: "tract" | "nta" | "zip" | "borough", id: string, places: Places | undefined) {
  const first = id.split("+")[0]!;
  if (kind === "nta") return places?.nta[first]?.[0] ?? id;
  if (kind === "tract")
    return places?.tract[first] ? `${places.tract[first]![0]}, ${places.tract[first]![2]}` : `tract ${id}`;
  if (kind === "borough") return places?.borough[first]?.[0] ?? id;
  return `ZIP ${id}`;
}
