// "Nearest traffic camera" on a building page: NYC DOT's closest working camera within about
// 1.2 km, with its picture now. Asked for after the page is up, so the page never waits on DOT;
// says nothing when DOT doesn't answer or no camera is near.
import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Panel } from "../dossier/stage/Workspace";
import { awayText, camTitle, LIVE_PATH, nearestCams, type TrafficCam, type TrafficCamsFile } from "../../lib/traffic";
import { LiveStill } from "./LiveStill";

export default function NearestCam({ lon, lat }: { lon: number; lat: number }) {
  const [near, setNear] = useState<{ cam: TrafficCam; m: number } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(LIVE_PATH)
      .then((r) => (r.ok ? (r.json() as Promise<TrafficCamsFile>) : undefined))
      .then((f) => {
        if (live && f) setNear(nearestCams(f.cams, [lon, lat])[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lon, lat]);
  if (!near) return null;
  const [x, y, name, , id] = near.cam;
  return (
    <Panel
      title="Nearest traffic camera"
      aside={awayText(near.m)}
      id="trafficcam"
      caption="Live from NYC DOT, a new picture every 2 seconds. DOT publishes stills, not video, and doesn't record them."
    >
      <p {...stylex.props(s.name)}>{camTitle(name)}</p>
      <LiveStill id={id} label={camTitle(name)} />
      <p {...stylex.props(s.more)}>
        <a href={`/?layers=trafficcams,boro&z=16/${y}/${x}`} {...stylex.props(s.a)}>
          Every traffic camera on the map
        </a>
      </p>
    </Panel>
  );
}

const s = stylex.create({
  name: { margin: 0, color: color.fg, fontSize: t.sm },
  more: { margin: "8px 0 0", fontSize: t.sm },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
});
