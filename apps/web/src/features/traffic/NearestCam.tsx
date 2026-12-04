// The nearest of NYC DOT's live traffic cameras to a building, a place or a business, with its
// picture now; a place lists a few, and any of them can be watched. Asked for after the page is
// up, so the page never waits on DOT; says nothing when DOT doesn't answer or no camera is near.
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { camTitle, nearestCams, type TrafficCam } from "../../lib/traffic";
import { awayShort, awayText } from "../../lib/trafficAway";
import { loadTrafficCams } from "./load";
import { LiveStill, type Shot } from "./LiveStill";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

type Box = ComponentType<{ title: string; aside?: ReactNode; caption?: ReactNode; children: ReactNode; id?: string }>;

const shortAway = awayShort;

export default function NearestCam({ lon, lat, n = 1, within = 1200, Box, folded = false }: {
  lon: number;
  lat: number;
  /** How many to offer: a building or a shop shows one, a neighborhood a few. */
  n?: number;
  within?: number;
  /** The page's own section frame (the dossier Panel or the page Section). */
  Box: Box;
  /** One row until asked (a building page: the picture crowded the top of the rail).
   *  The jump line near the top of the page (#trafficcam) opens it. Nothing is fetched while folded. */
  folded?: boolean;
}) {
  const [near, setNear] = useState<{ cam: TrafficCam; m: number }[] | null>(null);
  const [pick, setPick] = useState(0);
  const [shown_, setShown] = useState(!folded);
  useEffect(() => {
    if (!folded) return;
    const go = () => location.hash === "#trafficcam" && setShown(true);
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, [folded]);
  useEffect(() => {
    let live = true;
    void loadTrafficCams().then((f) => {
      if (live && f) setNear(nearestCams(f.cams, [lon, lat], Math.max(n, 6), within));
    });
    return () => {
      live = false;
    };
  }, [lon, lat, n, within]);
  if (!near?.length) return null;
  const shots: Shot[] = near.map(({ cam, m }) => ({ id: cam[4], label: camTitle(cam[2]), away: shortAway(m) }));
  const shown = near.slice(0, n);
  const cur = shown[pick] ?? shown[0]!;
  const [x, y] = cur.cam;
  return (
    <Box title={n > 1 ? msg.side_cam_nearby() : msg.side_cam_nearest()} aside={awayText(cur.m)} id="trafficcam"
      caption={shown_ ? msg.side_cam_caption() : undefined}>
      <p {...stylex.props(s.name, folded && s.row)}>
        <span>{camTitle(cur.cam[2])}</span>
        {folded ? (
          <button type="button" aria-expanded={shown_} onClick={() => setShown(!shown_)} {...stylex.props(s.toggle)}>
            {shown_ ? msg.side_hide() : msg.side_show()} <span aria-hidden="true">{shown_ ? "▴" : "▾"}</span>
          </button>
        ) : null}
      </p>
      {shown_ ? <LiveStill key={cur.cam[4]} id={cur.cam[4]} label={camTitle(cur.cam[2])} nearby={shots} /> : null}
      {shown_ && shown.length > 1 ? (
        <div role="group" aria-label={msg.side_cam_choose()} {...stylex.props(s.list)}>
          {shown.map((c, i) => (
            <button key={c.cam[4]} type="button" aria-pressed={i === pick} onClick={() => setPick(i)} {...stylex.props(s.pick, i === pick && s.pickOn)}>
              {camTitle(c.cam[2])} <span {...stylex.props(s.away)}>{shortAway(c.m)}</span>
            </button>
          ))}
        </div>
      ) : null}
      {shown_ ? <p {...stylex.props(s.more)}>
        <a href={localHref(`/?explore=1&layers=trafficcams,boro&z=16/${y}/${x}`)} {...stylex.props(s.a)}>{msg.side_cam_every()}</a>
      </p> : null}
    </Box>
  );
}

/** One line near the top of a page, when a camera is near: its corner, and a jump to the picture. */
export function CamLink({ lon, lat, within = 1200 }: { lon: number; lat: number; within?: number }) {
  const [near, setNear] = useState<{ cam: TrafficCam; m: number } | null>(null);
  useEffect(() => {
    let live = true;
    void loadTrafficCams().then((f) => {
      if (live && f) setNear(nearestCams(f.cams, [lon, lat], 1, within)[0] ?? null);
    });
    return () => {
      live = false;
    };
  }, [lon, lat, within]);
  if (!near) return null;
  return (
    <p {...stylex.props(s.jump)}>
      <span aria-hidden="true" {...stylex.props(s.dot)} />
      <a href="#trafficcam" {...stylex.props(s.a)}>{msg.side_cam_watch()}</a>
      <span {...stylex.props(s.away)}>{msg.side_cam_at({ label: camTitle(near.cam[2]), away: shortAway(near.m) })}</span>
    </p>
  );
}

const s = stylex.create({
  // Sits in a page column with no padding of its own: it keeps the column's inset (QA-280).
  jump: { margin: "12px 0 0", paddingInline: "24px", fontSize: t.sm, display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: "6px" },
  dot: { display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", cornerShape: "round", backgroundColor: color.fg, flexShrink: 0, alignSelf: "center" },
  name: { margin: 0, color: color.fg, fontSize: t.sm },
  row: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" },
  toggle: { flexShrink: 0, padding: 0, borderWidth: 0, borderStyle: "none", backgroundColor: "transparent", color: color.ice, fontSize: t.sm, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  more: { margin: "8px 0 0", fontSize: t.sm },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  list: { display: "grid", gap: "2px", marginTop: "8px" },
  pick: { display: "flex", justifyContent: "space-between", gap: "8px", paddingBlock: "4px", paddingInline: "6px", borderWidth: 0, borderStyle: "none", textAlign: "start",
    backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg2, fontSize: t.sm, cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  pickOn: { color: color.fg, backgroundColor: color.raise },
  away: { color: color.fg3, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
});
