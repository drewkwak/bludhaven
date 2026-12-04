// The license-plate reader layer's words on the map (alpr set): who runs the readers and where the
// map comes from, always on screen with the pins, and the card a clicked pin opens. Loaded only
// with the layer, so none of it is in the map's first view.
import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { compass, osmUrl, type CameraView } from "../../lib/cameras";
import { streetLine } from "@bludhaven/map/streets";
import { camTitle, nearestCams } from "../../lib/traffic";
import { awayShort } from "../../lib/trafficAway";
import { loadTrafficCams } from "../traffic/load";
import { BigView, type Shot } from "../traffic/LiveStill";
import { MapCard } from "../shell/MapCard";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

export function Cameras({
  v,
  cam,
  focus = [],
  onClose,
  onStreet,
}: {
  v: CameraView;
  cam: { i: number; x: number; y: number; streets?: string[] } | null;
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
        <CameraCard v={v} i={cam.i} streets={cam.streets ?? []} onClose={onClose} onStreet={onStreet} />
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
    <aside aria-label={m.app_alpr_title()} {...stylex.props(c.camKey)}>
      <div {...stylex.props(c.head, c.headRow)}>
        <span {...stylex.props(c.title)}>{m.app_alpr_title()}</span>
        <span {...stylex.props(c.camN)} title={m.app_alpr_count_title()}>{total.toLocaleString(intlLocale())}</span>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(c.close, c.fold)}>
          {open ? m.app_hide() : m.app_show()}
        </button>
      </div>
      {focus.length ? (
        <p {...stylex.props(c.camNote, c.lit)}>
          {m.app_alpr_lit({ lit: lit.toLocaleString(intlLocale()), maker: litName, rest: (total - lit).toLocaleString(intlLocale()) })}
        </p>
      ) : null}
      {open ? null : (
        <p {...stylex.props(c.camNote)}>
          {m.app_alpr_not_complete()} · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(c.a)}>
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
              <span {...stylex.props(c.camN)}>{v.byOperator[i]!.toLocaleString(intlLocale())}</span>
            </li>
          ) : null,
        )}
      </ul>
      <p {...stylex.props(c.camNote)}>
        {m.app_alpr_note()}
      </p>
      <p {...stylex.props(c.camNote)}>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(c.a)}>
          {v.set.attribution}
        </a>
        , {m.app_alpr_licence({ licence: v.set.licence, date: v.set.as_of.openstreetmap })}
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
  streets,
  onClose,
  onStreet,
}: {
  v: CameraView;
  i: number;
  /** The street it is on and the cross street, from the map (may be empty). */
  streets: readonly string[];
  onClose: () => void;
  onStreet: (i: number) => void;
}) {
  const row = v.set.cameras[i]!;
  const maker = v.set.makers[row[4]] ?? "Not recorded"; // the data's own word for a missing maker
  return (
    <MapCard label={m.app_alpr_one()} onClose={onClose} head={<span {...stylex.props(c.head)}>{m.app_alpr_one()}</span>}>
      {streets.length > 1 ? (
        <div {...stylex.props(c.line, c.where)}>{streetLine(streets)}</div>
      ) : (
        <button type="button" onClick={() => onStreet(i)} {...stylex.props(c.line, c.a, c.streetBtn)}>
          {streets.length ? `${streetLine(streets)} · ` : ""}{m.app_alpr_zoom()}
        </button>
      )}
      <div {...stylex.props(c.line)}>
        <i aria-hidden="true" {...stylex.props(c.camDot)} style={{ backgroundColor: v.colors[row[3]] }} />
        {v.set.operators[row[3]] === "Not recorded" ? m.app_alpr_run_by_unknown() : m.app_alpr_run_by({ operator: v.set.operators[row[3]] ?? "" })}
      </div>
      <div {...stylex.props(c.line)}>
        {maker === "Not recorded" || maker === "unknown" ? m.app_alpr_made_by_unknown() : m.app_alpr_made_by({ maker })}
      </div>
      <div {...stylex.props(c.line)}>
        {row[2] == null ? m.app_alpr_faces_unknown() : m.app_alpr_faces({ dir: compass(row[2]), deg: row[2] })}
      </div>
      {row[6] ? <div {...stylex.props(c.line)}>{m.app_alpr_edited({ date: row[6] })}</div> : null}
      <a href={localHref(osmUrl(row[5]))} target="_blank" rel="noreferrer" {...stylex.props(c.line, c.a, c.camLink)}>
        {m.app_alpr_fix()}
      </a>
      <LiveNear at={[row[0], row[1]]} />
      <div {...stylex.props(c.camNote)}>{v.set.attribution} · {m.app_alpr_community()}</div>
    </MapCard>
  );
}

/** NYC DOT's live cameras within a block or two of a plate reader: watch the corner it reads. */
function LiveNear({ at }: { at: [number, number] }) {
  const [shots, setShots] = useState<Shot[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void loadTrafficCams().then((f) => {
      if (live && f) setShots(nearestCams(f.cams, at, 4, 400).map(({ cam, m }) => ({ id: cam[4], label: camTitle(cam[2]), away: awayShort(m) })));
    });
    return () => {
      live = false;
    };
  }, [at[0], at[1]]);
  if (!shots?.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} {...stylex.props(c.line, c.a, c.streetBtn)}>
        {m.app_alpr_watch({ place: shots[0]!.label, away: shots[0]!.away ?? "" })}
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
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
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
    borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2,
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
    borderRadius: "50%", cornerShape: "round",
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
