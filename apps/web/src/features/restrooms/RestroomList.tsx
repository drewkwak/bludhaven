// The side panel (the sheet on a phone) when the Restrooms layer is on alone: how many are open
// now, the nearest ones to the middle of the map with their state, and where the list comes from.
// A row picks its dot on the map and flies there.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { nearestRestrooms, openState, type RestroomSet } from "@bludhaven/schema/restrooms";
import type { Boot } from "../../lib/boot";
import { stateText, toneOf, wallOf } from "../../lib/restrooms";
import { walkMinutes } from "../../lib/subway";
import { useNyNow } from "../park/now";
import { CITY_LIST, day, loadRestrooms, STALE_DAYS } from "./Restrooms";
import { pickRestroomAt, usePickedRestroom } from "./store";

const MIDTOWN: [number, number] = [-73.9857, 40.7484];

export default function RestroomList({
  boot,
  at,
  onGo,
}: {
  boot: Boot;
  /** The middle of the map; Midtown when the link didn't say. */
  at?: [number, number];
  onGo: (lon: number, lat: number) => void;
}) {
  const [set, setSet] = useState<RestroomSet | null | undefined>(undefined);
  const picked = usePickedRestroom();
  const now = useNyNow();
  useEffect(() => {
    let live = true;
    void loadRestrooms(boot).then((s) => live && setSet(s ?? null));
    return () => {
      live = false;
    };
  }, [boot]);
  const wall = now ? wallOf(now) : null;
  const open = useMemo(
    () => (set && wall ? set.rows.filter((r) => toneOf(openState(r, wall)) === 0).length : null),
    [set, wall?.dow, wall?.min, wall?.month],
  );
  const near = set ? nearestRestrooms(set.rows, at ?? MIDTOWN, 8, 5000) : [];
  const stale = set ? (Date.now() - Date.parse(`${set.as_of}T12:00:00Z`)) / 86_400_000 > STALE_DAYS : false;
  return (
    <>
      <div {...stylex.props(s.box)}>
        <span {...stylex.props(s.kick)}>Public restrooms</span>
        <span {...stylex.props(s.name)}>
          {set === null
            ? "The restroom list didn't load"
            : !set
              ? "Loading…"
              : open != null
                ? `${open.toLocaleString("en-US")} open now, of ${set.rows.length.toLocaleString("en-US")}`
                : `${set.rows.length.toLocaleString("en-US")} on the city's list`}
        </span>
        <span {...stylex.props(s.key)}>
          <i aria-hidden="true" {...stylex.props(s.dot, s.dOpen)} />
          Open
          <i aria-hidden="true" {...stylex.props(s.dot, s.dShut)} />
          Closed
          <i aria-hidden="true" {...stylex.props(s.dot, s.dUnsure)} />
          Can't tell
        </span>
      </div>
      {near.length && set ? (
        <div {...stylex.props(s.wrap)}>
          <h3 {...stylex.props(s.h)}>Nearest to {at ? "the middle of the map" : "Midtown"}</h3>
          <ul {...stylex.props(s.list)}>
            {near.map(({ i, m }) => {
              const r = set.rows[i]!;
              const st = wall ? openState(r, wall) : null;
              const tone = st ? toneOf(st) : null;
              return (
                <li key={i}>
                  <button
                    type="button"
                    aria-pressed={picked === i}
                    onClick={() => {
                      pickRestroomAt(i);
                      onGo(r[0], r[1]);
                    }}
                    {...stylex.props(s.btn, picked === i && s.on)}
                  >
                    <span {...stylex.props(s.row)}>
                      <span {...stylex.props(s.rName)}>{r[2]}</span>
                      <span {...stylex.props(s.away)}>{walkMinutes(m)} min</span>
                    </span>
                    {st && wall ? (
                      <span {...stylex.props(s.state, tone === 0 ? s.open : tone === 1 ? s.unsure : null)}>
                        {stateText(st, wall)}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {set ? (
        <p {...stylex.props(s.note)}>
          <a href={CITY_LIST} target="_blank" rel="noopener" {...stylex.props(s.a)}>
            City list
          </a>
          , {day(set.as_of)}
          {stale ? ". May be out of date" : ""}. Hours as posted.
        </p>
      ) : null}
    </>
  );
}

const s = stylex.create({
  box: {
    display: "grid",
    gap: space.s1,
    paddingBlock: space.s4,
    paddingInline: space.s6,
    color: color.fg,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule2,
  },
  kick: { fontSize: t.xs, color: color.fg3 },
  name: { fontSize: t.md, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  key: { display: "flex", alignItems: "center", gap: space.s2, fontSize: t.xs, color: color.fg3 },
  dot: { display: "inline-block", width: space.s2, height: space.s2, borderRadius: "50%", marginInlineStart: space.s1 },
  dOpen: { backgroundColor: color.better },
  dUnsure: { backgroundColor: color.typical },
  dShut: { backgroundColor: color.fg3 },
  wrap: { paddingBlock: space.s3, paddingInline: space.s6 },
  h: { margin: 0, marginBottom: space.s1, fontSize: t.xs, fontWeight: t.w500, color: color.fg3 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.s0 },
  btn: {
    display: "grid",
    gap: space.s0,
    width: "100%",
    paddingBlock: space.s2,
    paddingInline: space.s2,
    borderWidth: 0,
    borderStyle: "none",
    textAlign: "start",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  on: { backgroundColor: color.raise },
  row: { display: "flex", justifyContent: "space-between", gap: space.s2 },
  rName: { color: color.fg },
  away: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  state: { fontSize: t.xs, color: color.fg3 },
  open: { color: color.better },
  unsure: { color: color.typical },
  note: { margin: 0, paddingBlock: space.s2, paddingInline: space.s6, fontSize: t.xs, color: color.fg3 },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: space.s0 },
});
