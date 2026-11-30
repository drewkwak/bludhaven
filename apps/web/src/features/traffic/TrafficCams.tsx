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
import { PhoneSheet, usePhone } from "../shell/PhoneSheet";
import { Docked } from "../shell/KeyDock";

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
  const phone = usePhone();
  return (
    <>
      <TrafficKey file={file} failed={failed} stacked={stacked} hidden={phone && !!row} />
      {row && cam ? (
        <PhoneSheet>
        <div
          role="dialog"
          aria-label="Traffic camera"
          {...stylex.props(k.card)}
          style={phone ? undefined : { left: cam.x, top: under ? cam.y + 30 : cam.y }}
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
            <p {...stylex.props(k.note)}>Camera off.</p>
          )}
          <p {...stylex.props(k.note)}>
            NYC DOT · live still, every 2s. Not recorded.
          </p>
        </div>
        </PhoneSheet>
      ) : null}
    </>
  );
}

function TrafficKey({ file, failed, stacked, hidden }: { file?: TrafficCamsFile; failed: boolean; stacked: boolean; hidden: boolean }) {
  const [open, setOpen] = useState(true);
  const on = file ? file.cams.filter((c) => c[5]).length : 0;
  return (
    <Docked>
    <aside aria-label="Live traffic cameras" hidden={hidden} {...stylex.props(k.key, stacked && k.keyStacked, k.docked)}>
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
        <p {...stylex.props(k.note)}>NYC DOT not responding. Retry in a minute.</p>
      ) : !file ? (
        <p {...stylex.props(k.note, k.wideNote)}>Asking NYC DOT for its cameras…</p>
      ) : open ? (
        <p {...stylex.props(k.note, k.wideNote)}>
          Click a ring to watch. Faint ring: camera off.
        </p>
      ) : null}
    </aside>
    </Docked>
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
  // On a phone the key is one line, so several overlays' keys fit the short map; a failure still shows.
  wideNote: { display: { default: "block", [media.phone]: "none" } },
  card: {
    // Beside the ring on a laptop. On a phone the map is too short for it, so it is a sheet over the
    // bottom half of the screen (QA-269: it ran off the right edge, cutting off Close).
    position: { default: "absolute", [media.phone]: "fixed" },
    zIndex: { default: 6, [media.phone]: 40 },
    left: { default: null, [media.phone]: 0 },
    right: { default: null, [media.phone]: 0 },
    bottom: { default: null, [media.phone]: 0 },
    maxHeight: { default: null, [media.phone]: "60dvh" },
    overflowY: { default: null, [media.phone]: "auto" },
    backgroundColor: color.panel,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    paddingBlock: "8px",
    paddingInline: "10px",
    width: { default: "340px", [media.phone]: "auto" },
    transform: { default: "translate(12px,-50%)", [media.phone]: "none" },
    fontSize: t.sm,
  },
  // In the map's key dock (features/shell/KeyDock), which places it.
  docked: { position: "static", left: "auto", right: "auto", bottom: "auto", maxWidth: "100%", flexShrink: 0, pointerEvents: "auto" },
  key: {
    position: "absolute",
    zIndex: 4,
    right: "12px",
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 12px)` },
    maxWidth: "260px",
    backgroundColor: color.panel,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    paddingBlock: "8px",
    paddingInline: "10px",
    fontSize: t.sm,
  },
  keyStacked: {
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 120px)` },
  },
});
