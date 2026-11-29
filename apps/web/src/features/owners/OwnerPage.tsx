// /o/{id}: one owner network (ADR 0013). A ledger, not a hairball: every lot in a list with what
// links it, the organizations named on its lots, the keys with how many lots each joins, and a
// footprint of where the lots are. People are never named; their keys read as "officer, name withheld".
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { useMemo, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import {
  DossierPage,
  Empty,
  Facts,
  Section,
  pageStyles as ps,
} from "../dossier/Page";
import { NY_DATE, prettyAddress, prettyOwner } from "../dossier/format";
import type { NetworkView } from "../dossier/types";
import { BORO_NAME, keyChip, keyText, linkedBy, networkTitle } from "./words";

const PAGE = 60;
/** Where wrong links get reported. The project is open source; corrections are issues. */
const CORRECTIONS =
  "https://github.com/drewkwak/bludhaven/issues/new?labels=owner-network&title=Owner%20network%20correction";

export function OwnerPage({ v }: { v: NetworkView }) {
  const f = v.file;
  const [shown, setShown] = useState(PAGE);
  const [hover, setHover] = useState<number | null>(null);
  const title = networkTitle(f.name, !!f.office);
  const boros = Object.entries(f.boroughs).sort((a, b) => b[1] - a[1]);
  const where = boros.map(([b]) => BORO_NAME[b] ?? b);
  const linked = linkedBy(f.keys);
  const biggest = f.lots[0];

  const lede = (
    <>
      <b {...stylex.props(ps.b)}>{count(f.n)}</b> tax lots with{" "}
      <b {...stylex.props(ps.b)}>{count(f.units)}</b> homes
      {where.length
        ? ` in ${where.length === 1 ? where[0] : `${where.slice(0, -1).join(", ")} and ${where[where.length - 1]}`}`
        : ""}
      {f.orgs.length > 1 ? (
        <>
          , under <b {...stylex.props(ps.b)}>{count(f.orgs.length)}</b> owner
          names
        </>
      ) : null}
      .
      {linked
        ? ` They are joined by ${linked}, on HPD registrations${f.keys.some((k) => k.k === "deed") ? " and ACRIS deeds" : ""}.`
        : ""}
      {biggest?.[2]
        ? ` The largest is ${prettyAddress(biggest[1]) ?? formatBbl(biggest[0])}, with ${count(biggest[2])} homes.`
        : ""}
    </>
  );

  return (
    <DossierPage
      trail={[
        { href: "/", label: "New York City" },
        { label: "Owner networks" },
        { label: title },
      ]}
      kind="Owner network"
      id={`network ${f.id}`}
      title={title}
      where={
        f.office ? (
          <span {...stylex.props(ps.dim)}>
            Named after the business address that links the most of its lots
          </span>
        ) : undefined
      }
      lede={lede}
      actions={
        <>
          <a href={`/?net=${f.id}`} {...stylex.props(ps.action)}>
            Show its lots on the map
          </a>
          <a href={CORRECTIONS} {...stylex.props(ps.action)} rel="noopener">
            Report a wrong link
          </a>
        </>
      }
      main={
        <>
          <Footprint v={v} hover={hover} />
          <Section
            title="Lots"
            aside={
              f.lots.length < f.n
                ? `largest ${count(f.lots.length)} of ${count(f.n)}`
                : `${count(f.n)}`
            }
            id="lots"
            caption="Each lot with the keys that link it to the rest. An owner name links lots registered or recorded under the same name; a business address links lots whose owners give the same office; an officer links lots where the same person, at the same address, signs for the owner; a deed links two companies when one deeded a lot to the other for $100 or less. Names of people are never shown."
          >
            <ol {...stylex.props(s.ledger)}>
              {f.lots.slice(0, shown).map(([b, a, u, via, org], i) => (
                <li
                  key={b}
                  {...stylex.props(s.lot, i > 0 && s.ruled)}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                >
                  <a href={`/b/${b}`} {...stylex.props(s.lotA)}>
                    <span {...stylex.props(s.lotTop)}>
                      <span {...stylex.props(s.addr)}>
                        {prettyAddress(a) ?? formatBbl(b)}
                        <span {...stylex.props(ps.dim)}>
                          {" "}
                          · {BORO_NAME[b[0]!]}
                        </span>
                      </span>
                      <span {...stylex.props(s.units)}>
                        {u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : "–"}
                      </span>
                    </span>
                    <span {...stylex.props(s.chips)}>
                      {org >= 0 ? (
                        <span {...stylex.props(s.owner)}>
                          {prettyOwner(f.orgs[org]![0])}
                        </span>
                      ) : null}
                      {via
                        .filter(
                          (k) =>
                            f.keys[k]!.k !== "org" ||
                            f.keys[k]!.label !== f.orgs[org]?.[0],
                        )
                        .slice(0, 4)
                        .map((k) => (
                          <span
                            key={k}
                            title={keyText(f.keys[k]!)}
                            {...stylex.props(s.chip)}
                          >
                            {keyChip(f.keys[k]!)}
                          </span>
                        ))}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
            {shown < f.lots.length ? (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE * 4)}
                {...stylex.props(s.moreBtn)}
              >
                Show {count(Math.min(PAGE * 4, f.lots.length - shown))} more
                lots
              </button>
            ) : null}
          </Section>
        </>
      }
      side={
        <>
          <Section
            title="Owner names"
            aside={count(f.orgs.length)}
            id="orgs"
            caption="Corporate owners on HPD registrations and owners of record in PLUTO, by how many of the network's lots carry each."
          >
            {f.orgs.length ? (
              <Facts
                single
                rows={f.orgs
                  .slice(0, 15)
                  .map(([o, n]) => [prettyOwner(o), count(n)])}
              />
            ) : (
              <Empty>
                No organization is named; the lots are linked by addresses and
                officers.
              </Empty>
            )}
            {f.orgs.length > 15 ? (
              <p {...stylex.props(s.more)}>
                and {count(f.orgs.length - 15)} more
              </p>
            ) : null}
          </Section>
          <Section
            title="What links them"
            id="keys"
            caption="Keys that join two or more of these lots. A business address that may be someone's home is withheld, and so is every person."
          >
            <Facts
              single
              rows={f.keys
                .filter((k) => k.n >= 2 || k.k === "deed")
                .slice(0, 12)
                .map((k) => [
                  keyText(k),
                  `${count(k.n)} ${k.n === 1 ? "lot" : "lots"}`,
                ])}
            />
          </Section>
          <Section
            title="Data"
            id="data"
            caption={
              <>
                HPD multiple dwelling registrations
                {f.asOf.hpd ? ` through ${NY_DATE(f.asOf.hpd)}` : ""}{" "}
                {f.asOf.acris
                  ? `, ACRIS deeds through ${NY_DATE(f.asOf.acris)}`
                  : ""}{" "}
                and PLUTO{f.asOf.pluto ? ` (${NY_DATE(f.asOf.pluto)})` : ""}.
                Rebuilt {NY_DATE(v.refreshed)}. Grouping is an inference from
                public records and can be wrong; one- and two-family homes,
                co-ops, condominiums and public owners are never included.
                Method: ADR 0013.
              </>
            }
          >
            <Facts
              single
              rows={[
                [
                  "Networks in the city",
                  v.networks != null ? count(v.networks) : "–",
                ],
                [
                  "Boroughs",
                  boros
                    .map(
                      ([b, n]) =>
                        `${BORO_NAME[b]?.replace("the ", "") ?? b} ${count(n)}`,
                    )
                    .join(", "),
                ],
              ]}
            />
          </Section>
        </>
      }
    />
  );
}

/** Where the lots are: one dot per lot, area by homes. No basemap; the full map is one click away. */
function Footprint({ v, hover }: { v: NetworkView; hover: number | null }) {
  const all = v.file.at;
  const geom = useMemo(() => {
    const pts = all.filter((p) => p[0] !== 0);
    if (!pts.length) return null;
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    // Pad to at least a neighborhood's width, so two lots on one block do not fill the frame.
    const k = Math.cos((40.7 * Math.PI) / 180);
    const span = Math.max((x1 - x0) * k, y1 - y0, 0.02) * 1.15;
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    const W = 640,
      H = 240,
      sc = Math.min(W, H * 2.2) / span;
    const max = Math.max(1, ...pts.map((p) => p[2]));
    return {
      W,
      H,
      placed: pts.length,
      // Same order as the lots, so hovering a row rings its dot; lots with no point get none.
      dots: all.map(([x, y, u]) =>
        x === 0
          ? null
          : {
              x: W / 2 + (x - cx) * k * sc,
              y: H / 2 - (y - cy) * sc,
              r: 1.5 + 6 * Math.sqrt(u / max),
            },
      ),
    };
  }, [all]);
  if (!geom) return null;
  const hi = hover != null ? geom.dots[hover] : undefined;
  return (
    <Section
      title="Where"
      aside={`${count(geom.placed)} lots placed`}
      id="where"
      caption="Each dot is a lot, its area by homes. North is up; the frame fits the network."
    >
      <svg
        viewBox={`0 0 ${geom.W} ${geom.H}`}
        role="img"
        aria-label={`Map of the network's ${geom.placed} lots`}
        {...stylex.props(s.fp)}
      >
        {geom.dots.map((d, i) =>
          d ? (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.r}
              {...stylex.props(s.dot)}
            />
          ) : null,
        )}
        {hi ? (
          <circle cx={hi.x} cy={hi.y} r={hi.r + 3} {...stylex.props(s.dotHi)} />
        ) : null}
      </svg>
    </Section>
  );
}

const s = stylex.create({
  ledger: { listStyle: "none", margin: 0, padding: 0 },
  ruled: { borderTop: `1px solid ${color.rule}` },
  lot: {},
  lotA: {
    display: "block",
    paddingBlock: "8px",
    color: color.fg2,
    textDecoration: "none",
    ":hover": { color: color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  lotTop: { display: "flex", justifyContent: "space-between", gap: "12px" },
  addr: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  units: { fontVariantNumeric: "tabular-nums", color: color.fg, flexShrink: 0 },
  chips: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px",
    marginTop: "4px",
    fontSize: t.xs,
  },
  owner: { color: color.fg2 },
  chip: {
    color: color.fg3,
    borderLeft: `1px solid ${color.rule2}`,
    paddingLeft: "6px",
  },
  more: { marginTop: "6px", marginBottom: 0, fontSize: t.xs, color: color.fg3 },
  moreBtn: {
    marginTop: "12px",
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    borderBottom: `1px solid ${color.rule2}`,
    ":hover": { color: color.fg },
  },
  fp: { display: "block", width: "100%", height: "auto" },
  dot: { fill: color.fg3, fillOpacity: 0.55 },
  dotHi: { fill: "none", stroke: color.ice, strokeWidth: 1.5 },
});
