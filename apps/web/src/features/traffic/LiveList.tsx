// The cameras near the middle of the map, as a list: the keyboard's way to the live pictures
// (the rings on the map need a pointer). Each opens the picture big, with its neighbors a key away.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { awayText, camTitle, nearestCams, type TrafficCamsFile } from "../../lib/traffic";
import { BigView, type Shot } from "./LiveStill";

/** The side panel when the live cameras are asked about alone: how many are on, and the nearest ones. */
export default function LiveList({
  file,
  failed,
  at,
}: {
  file?: TrafficCamsFile;
  failed: boolean;
  /** The middle of the map; Midtown when the link didn't say. */
  at?: [number, number];
}) {
  return (
    <>
      <div {...stylex.props(s.box)}>
        <span {...stylex.props(s.kick)}>Live traffic cameras · NYC DOT</span>
        <span {...stylex.props(s.name)}>
          {file
            ? `${file.cams.filter((c) => c[5]).length.toLocaleString("en-US")} cameras on now`
            : failed
              ? "NYC DOT's cameras didn't answer"
              : "Asking NYC DOT…"}
        </span>
        <span {...stylex.props(s.go)}>
          Click a ring on the map, or a camera below, to watch that corner: a new picture every 2 seconds. DOT publishes
          stills, not video, and doesn't record them. Any building page shows its nearest camera.
        </span>
      </div>
      {file ? (
        <Nearest file={file} at={at ?? [-73.9857, 40.7484]} near={at ? "the middle of the map" : "Midtown"} />
      ) : null}
    </>
  );
}

function Nearest({ file, at, near }: { file: TrafficCamsFile; at: [number, number]; near: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const shots: Shot[] = nearestCams(file.cams, at, 8, 50_000).map(({ cam, m }) => ({
    id: cam[4],
    label: camTitle(cam[2]),
    away: awayText(m).replace(/, about .*$/, ""),
  }));
  if (!shots.length) return null;
  return (
    <div {...stylex.props(s.wrap)}>
      <h3 {...stylex.props(s.h)}>Nearest to {near}</h3>
      <ul {...stylex.props(s.list)}>
        {shots.map((x, i) => (
          <li key={x.id}>
            <button type="button" onClick={() => setOpen(i)} {...stylex.props(s.btn)}>
              <span>{x.label}</span>
              <span {...stylex.props(s.away)}>{x.away}</span>
            </button>
          </li>
        ))}
      </ul>
      {open != null ? <BigView shots={shots} start={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

const s = stylex.create({
  // As the other side-panel heads (Workspace's building row), without the hover: this one isn't a link.
  box: {
    display: "grid",
    gap: "2px",
    paddingBlock: "14px",
    paddingInline: "20px",
    color: color.fg,
    borderBottom: `1px solid ${color.rule2}`,
  },
  kick: { fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  name: { fontSize: t.md, fontWeight: t.w500 },
  go: { fontSize: t.sm, color: color.fg3 },
  wrap: { paddingBlock: "12px", paddingInline: "20px" },
  h: {
    margin: "0 0 4px",
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg3,
    textTransform: "uppercase",
    letterSpacing: "0.08em",
  },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "2px" },
  btn: {
    display: "flex",
    width: "100%",
    justifyContent: "space-between",
    gap: "8px",
    paddingBlock: "6px",
    paddingInline: "6px",
    borderWidth: 0,
    borderStyle: "none",
    textAlign: "start",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: color.fg2,
    fontSize: t.sm,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  away: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
});
