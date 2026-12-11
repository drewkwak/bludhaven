// The side panel while the priority streets are on the map alone: the board a search named, with
// its corridors and its intersections (each flies the map there), or every board to pick from.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { boardIn } from "./asked";
import type { Board } from "./data.server";
import { boardLabel } from "./label";
import { getBoard } from "./load";
import { BOROUGHS } from "./names";
import { BOARD_VIEW } from "./views";

const cam = (key: string) => {
  const [z, lat, lon] = (BOARD_VIEW[key] ?? "").split("/").map(Number);
  return z !== undefined && lat !== undefined && lon !== undefined && Number.isFinite(z + lat + lon)
    ? { z, lat, lon }
    : undefined;
};

export default function PriorityPanel({
  q,
  onGo,
  onBoard,
  onLight,
}: {
  q: string | undefined;
  onGo: (lon: number, lat: number, zoom: number) => void;
  onBoard: (label: string | undefined) => void;
  onLight: (board: string, name: string | null) => void;
}) {
  const key = q === undefined ? undefined : boardIn(q);
  const [board, setBoard] = useState<{ key: string; v: Board | null } | null>(null);
  useEffect(() => {
    if (key === undefined) return;
    let live = true;
    void getBoard({ data: key }).then((v) => {
      if (live) setBoard({ key, v });
    });
    return () => {
      live = false;
    };
  }, [key]);
  const pick = (k: string) => {
    const c = cam(k);
    if (c !== undefined) onGo(c.lon, c.lat, c.z);
    onBoard(`${boardLabel(k)} ${m.ps_crumb().toLowerCase()}`);
  };
  const v = board !== null && board.key === key ? board.v : null;
  return (
    <section {...stylex.props(s.wrap)} aria-label={m.ps_map_title()}>
      <p {...stylex.props(s.kick)}>{m.ps_map_title()}</p>
      <h2 {...stylex.props(s.title)}>{key === undefined ? m.ps_h_boards() : boardLabel(key)}</h2>
      <p {...stylex.props(s.note)}>{m.ps_map_note()}</p>
      {key === undefined ? null : (
        <button type="button" onClick={() => onBoard(undefined)} {...stylex.props(s.back)}>
          {m.ps_map_back()}
        </button>
      )}
      {key !== undefined && v !== null ? (
        <BoardLists k={key} v={v} onGo={onGo} onLight={(n) => onLight(key, n)} />
      ) : null}
      {key === undefined ? <BoardPicker pick={pick} /> : null}
      <p {...stylex.props(s.note)}>
        <a href={localHref("/suggest")} {...stylex.props(s.a)}>
          {m.ps_report()}
        </a>
      </p>
    </section>
  );
}

function BoardLists({
  k,
  v,
  onGo,
  onLight,
}: {
  k: string;
  v: Board;
  onGo: (lon: number, lat: number, zoom: number) => void;
  onLight: (name: string | null) => void;
}) {
  return (
    <>
      {v.c.length > 0 ? (
        <>
          <h3 {...stylex.props(s.h)}>{m.ps_h_corridors()}</h3>
          <ul {...stylex.props(s.list)}>
            {v.c.map(([street, spans, unsure]) => (
              <li
                key={street}
                onMouseEnter={() => onLight(street)}
                onMouseLeave={() => onLight(null)}
                {...stylex.props(s.item)}
              >
                <strong>
                  {unsure === 1 ? "≈ " : ""}
                  {street}
                </strong>{" "}
                {spans.map(([from, to]) => m.ps_span({ from: from || m.ps_edge(), to: to || m.ps_edge() })).join("; ")}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {v.i.length > 0 ? (
        <>
          <h3 {...stylex.props(s.h)}>{m.ps_h_inters()}</h3>
          <ul {...stylex.props(s.list)}>
            {v.i.map(([name, sure, lat, lon]) => (
              <li key={`${name}${lat}`}>
                <button
                  type="button"
                  onClick={() => onGo(lon, lat, 17)}
                  onMouseEnter={() => onLight(name)}
                  onMouseLeave={() => onLight(null)}
                  onFocus={() => onLight(name)}
                  onBlur={() => onLight(null)}
                  {...stylex.props(s.btn)}
                >
                  {sure === 1 ? "" : "≈ "}
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p {...stylex.props(s.note)}>
        <a href={localHref(`/priority-streets/${k}`)} {...stylex.props(s.a)}>
          {m.ps_map_list()}
        </a>
      </p>
    </>
  );
}

function BoardPicker({ pick }: { pick: (key: string) => void }) {
  return (
    <ul {...stylex.props(s.list)}>
      {BOROUGHS.flatMap(([slug, , n]) =>
        [...Array.from({ length: n }, (_, i) => `${slug}-${i + 1}`), `${slug}-parks`].map((k) => (
          <li key={k}>
            <button type="button" onClick={() => pick(k)} {...stylex.props(s.btn)}>
              {boardLabel(k)}
            </button>
          </li>
        )),
      )}
    </ul>
  );
}

const s = stylex.create({
  wrap: { display: "grid", gap: space.s2, paddingBlock: space.s4, paddingInline: space.s6, color: color.fg },
  kick: { margin: 0, fontSize: t.xs, color: color.fg3 },
  title: { margin: 0, fontSize: t.md, fontWeight: t.w600 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  h: { margin: 0, marginTop: space.s2, fontSize: t.xs, fontWeight: t.w500, color: color.fg3 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.s0 },
  btn: {
    width: `calc(100% + 2 * ${space.s3})`,
    marginInline: `calc(-1 * ${space.s3})`,
    paddingBlock: space.s1,
    paddingInline: space.s3,
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: shape.radius,
    textAlign: "start",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  back: {
    justifySelf: "start",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: { default: "none", [media.hover]: { default: "none", ":hover": "underline" } },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  item: {
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: t.lh,
    borderRadius: shape.radius,
    backgroundColor: { default: null, [media.hover]: { default: null, ":hover": color.raise } },
  },
  a: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "underline", textDecorationColor: color.rule2 },
});
