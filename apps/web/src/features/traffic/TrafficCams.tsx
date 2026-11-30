// NYC DOT's live traffic cameras on the map: the key (how many, where the pictures come from) and
// the card a clicked ring opens, with the camera's picture now, refreshed every 2 seconds. DOT
// publishes stills, not video, and records nothing. Loaded only with the layer.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { awayText, camTitle, nearestCams, type TrafficCamsFile } from "../../lib/traffic";
import { LiveStill } from "./LiveStill";

export function TrafficCams({
  file,
  failed,
  cam,
  under,
  stacked,
  onClose,
}: {
  file?: TrafficCamsFile;
  failed: boolean;
  cam: { i: number; x: number; y: number } | null;
  under: boolean;
  /** The plate-reader key is on screen too: this one sits above it. */
  stacked: boolean;
  onClose: () => void;
}) {
  const row = cam && file ? file.cams[cam.i] : undefined;
  return (
    <>
      <TrafficKey file={file} failed={failed} stacked={stacked} />
      {row && cam ? (
        <div
          role="dialog"
          aria-label="Traffic camera"
          {...stylex.props(k.card)}
          style={{ left: cam.x, top: under ? cam.y + 30 : cam.y }}
        >
          <div {...stylex.props(k.head)}>
            <span {...stylex.props(k.title)}>{camTitle(row[2])}</span>
            <button type="button" aria-label="Close" onClick={onClose} {...stylex.props(k.close)}>
              Close
            </button>
          </div>
          {row[3] ? <div {...stylex.props(k.sub)}>{row[3]} · NYC DOT traffic camera</div> : null}
          {row[5] ? (
            <LiveStill key={row[4]} id={row[4]} label={camTitle(row[2])} nearby={nearestCams(file!.cams, [row[0], row[1]], 8, 3000).map(({ cam, m }) => ({ id: cam[4], label: camTitle(cam[2]), away: m < 5 ? "here" : awayText(m).replace(/, about .*$/, "") }))} />
          ) : (
            <p {...stylex.props(k.note)}>DOT lists this camera as off right now.</p>
          )}
          <p {...stylex.props(k.note)}>
            Live from NYC DOT, a new picture every 2 seconds. DOT publishes stills, not video, and doesn't record them.
          </p>
        </div>
      ) : null}
    </>
  );
}

function TrafficKey({ file, failed, stacked }: { file?: TrafficCamsFile; failed: boolean; stacked: boolean }) {
  const [open, setOpen] = useState(true);
  const on = file ? file.cams.filter((c) => c[5]).length : 0;
  return (
    <aside aria-label="Live traffic cameras" {...stylex.props(k.key, stacked && k.keyStacked)}>
      <div {...stylex.props(k.head)}>
        <span {...stylex.props(k.title)}>
          <i aria-hidden="true" {...stylex.props(k.ring)} />
          Live traffic cameras
        </span>
        {file ? <span {...stylex.props(k.n)}>{on.toLocaleString("en-US")}</span> : null}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(k.close)}>
          {open ? "Hide" : "Show"}
        </button>
      </div>
      {failed ? (
        <p {...stylex.props(k.note)}>NYC DOT's camera list didn't answer. Try again in a minute.</p>
      ) : !file ? (
        <p {...stylex.props(k.note)}>Asking NYC DOT for its cameras…</p>
      ) : open ? (
        <p {...stylex.props(k.note)}>
          Click a ring to watch it. Pictures come from NYC DOT through this site, updated every 2 seconds; a faint ring
          is a camera that's off.
        </p>
      ) : null}
    </aside>
  );
}

const k = stylex.create({
  head: { display: "flex", alignItems: "baseline", gap: "10px", justifyContent: "space-between" },
  title: { fontWeight: t.w500, color: color.fg, display: "flex", alignItems: "center" },
  sub: { fontSize: t.xs, color: color.fg3, marginTop: "2px" },
  n: { marginInlineStart: "auto", color: color.fg3, fontVariantNumeric: "tabular-nums" },
  ring: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    borderWidth: "2px",
    borderStyle: "solid",
    borderColor: color.fg,
    boxSizing: "border-box",
    marginInlineEnd: "6px",
    flexShrink: 0,
  },
  close: {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    color: color.fg3,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: { default: "none", ":hover": "underline" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  note: { margin: "6px 0 0", fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  card: {
    position: "absolute",
    zIndex: 6,
    backgroundColor: color.panel,
    border: `1px solid ${color.rule2}`,
    paddingBlock: "8px",
    paddingInline: "10px",
    width: { default: "340px", [media.phone]: "260px" },
    transform: "translate(12px,-50%)",
    fontSize: t.sm,
  },
  key: {
    position: "absolute",
    zIndex: 4,
    right: "12px",
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 12px)` },
    maxWidth: "260px",
    backgroundColor: color.panel,
    border: `1px solid ${color.rule2}`,
    paddingBlock: "8px",
    paddingInline: "10px",
    fontSize: t.sm,
  },
  keyStacked: {
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 120px)` },
  },
});
