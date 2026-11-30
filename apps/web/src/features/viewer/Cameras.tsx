// The license-plate reader layer's words on the map (alpr set): who runs the readers and where the
// map comes from, always on screen with the pins, and the card a clicked pin opens. Loaded only
// with the layer, so none of it is in the map's first view.
import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { compass, osmUrl, type CameraView } from "../../lib/cameras";
import { streetLine } from "@bludhaven/map/streets";
import { awayText, camTitle, nearestCams } from "../../lib/traffic";
import { loadTrafficCams } from "../traffic/load";
import { BigView, type Shot } from "../traffic/LiveStill";
import { PhoneSheet, usePhone } from "../shell/PhoneSheet";

export function Cameras({
  v,
  cam,
  under,
  focus = [],
  onClose,
  onStreet,
}: {
  v: CameraView;
  cam: { i: number; x: number; y: number; streets?: string[] } | null;
  under: boolean;
  /** Makers the question names, drawn bright while the rest dim. */
  focus?: readonly number[];
  onClose: () => void;
  /** Takes the map to street level at this camera. */
  onStreet: (i: number) => void;
}) {
  return (
    <>
      <CameraKey v={v} focus={focus} />
      {cam && v.set.cameras[cam.i] ? (
        <CameraCard v={v} i={cam.i} x={cam.x} y={cam.y} streets={cam.streets ?? []} under={under} onClose={onClose} onStreet={onStreet} />
      ) : null}
    </>
  );
}

/** Who runs the cameras on the map, and where the map comes from: always on screen with the layer (ODbL credit). */
function CameraKey({ v, focus }: { v: CameraView; focus: readonly number[] }) {
  const total = v.set.cameras.length;
  const lit = focus.length ? v.set.cameras.filter((c) => focus.includes(c[4])).length : 0;
  const litName = focus.map((i) => v.set.makers[i]).join(", ");
  // Folds to its first line so it doesn't cover the map (QA-110); the credit stays on that line.
  const [open, setOpen] = useState(true);
  return (
    <aside aria-label="License-plate readers" {...stylex.props(c.camKey)}>
      <div {...stylex.props(c.head, c.headRow)}>
        <span {...stylex.props(c.title)}>License-plate readers</span>
        <span {...stylex.props(c.camN)} title="Readers mapped citywide">{total.toLocaleString("en-US")}</span>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(c.close, c.fold)}>
          {open ? "Hide" : "Show"}
        </button>
      </div>
      {focus.length ? (
        <p {...stylex.props(c.camNote, c.lit)}>
          Bright: {lit.toLocaleString("en-US")} made by {litName}. Dimmed: the other {(total - lit).toLocaleString("en-US")}.
        </p>
      ) : null}
      {open ? null : (
        <p {...stylex.props(c.camNote)}>
          Not complete · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(c.a)}>
            {v.set.attribution}
          </a>
        </p>
      )}
      {open ? (
      <>
      <ul {...stylex.props(c.camOps)}>
        {v.set.operators.map((o, i) =>
          v.byOperator[i] ? (
            <li key={o} {...stylex.props(c.camOp)}>
              <i aria-hidden="true" {...stylex.props(c.camDot)} style={{ backgroundColor: v.colors[i] }} />
              {o}
              <span {...stylex.props(c.camN)}>{v.byOperator[i]!.toLocaleString("en-US")}</span>
            </li>
          ) : null,
        )}
      </ul>
      <p {...stylex.props(c.camNote)}>
        Community-mapped, not complete: a place with none may have readers nobody has mapped.
      </p>
      <p {...stylex.props(c.camNote)}>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(c.a)}>
          {v.set.attribution}
        </a>
        , {v.set.licence}, as of {v.set.as_of.openstreetmap}
      </p>
      </>
      ) : null}
    </aside>
  );
}

/** One camera: who runs it, its maker, the way it faces, and where to check or fix it. */
function CameraCard({
  v,
  i,
  x,
  y,
  streets,
  under,
  onClose,
  onStreet,
}: {
  v: CameraView;
  i: number;
  /** The street it is on and the cross street, from the map (may be empty). */
  streets: readonly string[];
  x: number;
  y: number;
  under: boolean;
  onClose: () => void;
  onStreet: (i: number) => void;
}) {
  const row = v.set.cameras[i]!;
  const maker = v.set.makers[row[4]] ?? "Not recorded";
  const phone = usePhone();
  return (
    <PhoneSheet>
    <div
      role="dialog"
      aria-label="License-plate reader"
      {...stylex.props(c.card)}
      style={phone ? undefined : { left: x, top: under ? y + 30 : y }}
    >
      <div {...stylex.props(c.camHead)}>
        <span {...stylex.props(c.head)}>License-plate reader</span>
        <button type="button" aria-label="Close" onClick={onClose} {...stylex.props(c.close)}>
          Close
        </button>
      </div>
      {streets.length > 1 ? (
        <div {...stylex.props(c.line, c.where)}>{streetLine(streets)}</div>
      ) : (
        <button type="button" onClick={() => onStreet(i)} {...stylex.props(c.line, c.a, c.streetBtn)}>
          {streets.length ? `${streetLine(streets)} · ` : ""}Zoom to the street
        </button>
      )}
      <div {...stylex.props(c.line)}>
        <i aria-hidden="true" {...stylex.props(c.camDot)} style={{ backgroundColor: v.colors[row[3]] }} />
        Run by {v.set.operators[row[3]] === "Not recorded" ? "an operator not recorded" : v.set.operators[row[3]]}
      </div>
      <div {...stylex.props(c.line)}>
        Made by {maker === "Not recorded" || maker === "unknown" ? "a maker not recorded" : maker}
      </div>
      <div {...stylex.props(c.line)}>
        {row[2] == null ? "The way it faces isn't recorded" : `Faces ${compass(row[2])} (${row[2]}°)`}
      </div>
      {row[6] ? <div {...stylex.props(c.line)}>Last edited on OpenStreetMap {row[6]}</div> : null}
      <a href={osmUrl(row[5])} target="_blank" rel="noreferrer" {...stylex.props(c.line, c.a, c.camLink)}>
        Check or fix on OpenStreetMap
      </a>
      <LiveNear at={[row[0], row[1]]} />
      <div {...stylex.props(c.camNote)}>{v.set.attribution} · community-mapped, not complete</div>
    </div>
    </PhoneSheet>
  );
}

/** NYC DOT's live cameras within a block or two of a plate reader: watch the corner it reads. */
function LiveNear({ at }: { at: [number, number] }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void loadTrafficCams().then((f) => {
      if (live && f) setShots(nearestCams(f.cams, at, 4, 400).map(({ cam, m }) => ({ id: cam[4], label: camTitle(cam[2]), away: awayText(m).replace(/, about .*$/, "") })));
    });
    return () => {
      live = false;
    };
  }, [at[0], at[1]]);
  if (!shots?.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} {...stylex.props(c.line, c.a, c.streetBtn)}>
        Watch NYC DOT's live camera at {shots[0]!.label} ({shots[0]!.away})
      </button>
      {open ? <BigView shots={shots} start={0} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const c = stylex.create({
  head: { fontWeight: t.w500, color: color.fg },
  headRow: { display: "flex", alignItems: "baseline" },
  where: { color: color.fg },
  streetBtn: { display: "block", padding: 0, borderStyle: "none", backgroundColor: "transparent", font: "inherit", cursor: "pointer", textAlign: "start" },
  fold: { marginInlineStart: "10px" },
  title: { whiteSpace: "nowrap" },
  lit: { color: color.fg2 },
  line: {
    fontSize: t.sm,
    color: color.fg2,
    marginTop: "2px",
    fontVariantNumeric: "tabular-nums",
    display: "flex",
    alignItems: "center",
  },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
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
  card: {
    // Beside the dot on a laptop; a sheet over the bottom of the screen on a phone, whose map is too
    // short to hold it (QA-269).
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
    minWidth: { default: "220px", [media.phone]: 0 },
    maxWidth: { default: "300px", [media.phone]: "none" },
    transform: { default: "translate(12px,-50%)", [media.phone]: "none" },
    fontSize: t.sm,
  },
  camHead: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px" },
  camLink: { display: "inline-block", marginTop: "6px", color: color.ice },
  camKey: {
    position: "absolute",
    zIndex: 4,
    left: "12px",
    bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 12px)` },
    maxWidth: "290px",
    backgroundColor: color.panel,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    paddingBlock: "8px",
    paddingInline: "10px",
    fontSize: t.sm,
  },
  camOps: { listStyle: "none", margin: "6px 0", padding: 0, display: "grid", rowGap: "2px", color: color.fg2 },
  camOp: { display: "flex", alignItems: "center", gap: "6px" },
  camDot: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    flexShrink: 0,
    marginInlineEnd: "6px",
  },
  camN: {
    marginInlineStart: "auto",
    paddingInlineStart: "8px",
    color: color.fg3,
    fontWeight: t.w400,
    fontVariantNumeric: "tabular-nums",
  },
  camNote: { margin: "4px 0 0", fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
});
