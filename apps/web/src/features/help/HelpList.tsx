// The side panel (the sheet on a phone) when the Help layer is on alone: how many places of the
// kinds switched on are open now, the kind chips, the nearest places to the middle of the map with
// their state, and where the lists come from. A row picks its dot on the map and flies there.
import * as stylex from "@stylexjs/stylex";
import { useMemo } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { help as HELP_COLOR } from "@bludhaven/ui/tokens/help";
import type { Boot } from "../../lib/boot";
import { nearestHelp } from "../../lib/help";
import { walkMinutes } from "../../lib/subway";
import { CITY_LIST, day, KindChips, useHelpPoints } from "./Help";
import { useHelpKinds } from "./kinds";
import { pickRestroomAt, usePickedRestroom } from "./store";

const MIDTOWN: [number, number] = [-73.9857, 40.7484];

export default function HelpList({
  boot,
  at,
  onGo,
}: {
  boot: Boot;
  /** The middle of the map; Midtown when the link didn't say. */
  at?: [number, number];
  onGo: (lon: number, lat: number) => void;
}) {
  const { points, help, rr, failed } = useHelpPoints(boot);
  const kinds = useHelpKinds();
  const picked = usePickedRestroom();
  const shown = useMemo(() => (points ?? []).filter((p) => kinds.has(p.kind) && !p.small), [points, kinds]);
  const open = shown.filter((p) => p.tone === 0).length;
  const kiosks = useMemo(() => (points ?? []).filter((p) => p.small && kinds.has(p.kind)).length, [points, kinds]);
  const near = points ? nearestHelp(points, kinds, at ?? MIDTOWN, 8, 5000) : [];
  return (
    <>
      <div {...stylex.props(s.box)}>
        <span {...stylex.props(s.kick)}>Free help</span>
        <span {...stylex.props(s.name)}>
          {failed
            ? "The lists didn't load"
            : !points
              ? "Loading…"
              : `${open.toLocaleString("en-US")} open now, of ${shown.length.toLocaleString("en-US")}`}
        </span>
        {points ? <KindChips points={points} /> : null}
        {kiosks ? (
          <span {...stylex.props(s.kick)}>
            Small dots: {kiosks.toLocaleString("en-US")} LinkNYC kiosks (Wi-Fi, calls, charging)
          </span>
        ) : null}
      </div>
      {near.length ? (
        <div {...stylex.props(s.wrap)}>
          <h3 {...stylex.props(s.h)}>Nearest to {at ? "the middle of the map" : "Midtown"}</h3>
          <ul {...stylex.props(s.list)}>
            {near.map(({ p, m }) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={picked === p.id}
                  onClick={() => {
                    pickRestroomAt(p.id);
                    onGo(p.lon, p.lat);
                  }}
                  {...stylex.props(s.btn, picked === p.id && s.on)}
                >
                  <span {...stylex.props(s.row)}>
                    <span {...stylex.props(s.rName)}>{p.name}</span>
                    <span {...stylex.props(s.away)}>{walkMinutes(m)} min</span>
                  </span>
                  <span {...stylex.props(s.line)}>
                    <i
                      aria-hidden="true"
                      {...stylex.props(s.dot)}
                      style={{ backgroundColor: HELP_COLOR.kind[p.kind] }}
                    />
                    <span>{p.sub}</span>
                    <span aria-hidden="true">·</span>
                    <span {...stylex.props(p.tone === 0 ? s.open : p.state.endsWith("call ahead") ? s.unsure : null)}>
                      {p.state}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {points ? (
        <p {...stylex.props(s.note)}>
          {help ? `City lists: ${[...new Set(help.srcs.map((x) => x.agency))].join(", ")}` : null}
          {help && rr ? "; " : null}
          {rr ? (
            <>
              <a href={CITY_LIST} target="_blank" rel="noopener" {...stylex.props(s.a)}>
                restrooms
              </a>
              , {day(rr.as_of)}
            </>
          ) : null}
          . Hours as posted.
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
  dot: { display: "inline-block", width: space.s2, height: space.s2, borderRadius: "50%", flexShrink: 0 },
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
  line: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s1,
    fontSize: t.xs,
    color: color.fg3,
  },
  open: { color: color.better },
  unsure: { color: color.typical },
  note: { margin: 0, paddingBlock: space.s2, paddingInline: space.s6, fontSize: t.xs, color: color.fg3 },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: space.s0 },
});
