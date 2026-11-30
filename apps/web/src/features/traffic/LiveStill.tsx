// One NYC DOT camera's picture now, refreshed every 2 seconds while it's on screen. Each new still
// loads off screen first and swaps in when ready, so the picture never blinks to empty. Shared by
// the map card and the building page.
import { useEffect, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { stillUrl } from "../../lib/traffic";

const EVERY_MS = 2000;

export function LiveStill({ id, label }: { id: string; label: string }) {
  const [src, setSrc] = useState(() => stillUrl(id, Math.floor(Date.now() / EVERY_MS)));
  const [state, setState] = useState<"loading" | "ok" | "off">("loading");
  const [at, setAt] = useState<Date | undefined>();
  useEffect(() => {
    let live = true;
    let fails = 0;
    const load = () => {
      if (document.hidden) return;
      const next = stillUrl(id, Math.floor(Date.now() / EVERY_MS));
      const img = new Image();
      img.onload = () => {
        if (!live) return;
        fails = 0;
        setSrc(next);
        setState("ok");
        setAt(new Date());
      };
      img.onerror = () => {
        if (!live) return;
        if (++fails >= 3) setState("off");
      };
      img.src = next;
    };
    setState("loading");
    load();
    const timer = setInterval(load, EVERY_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id]);
  return (
    <figure {...stylex.props(s.fig)}>
      {state === "off" ? (
        <div {...stylex.props(s.empty)}>No picture from this camera right now.</div>
      ) : state === "loading" ? (
        <div {...stylex.props(s.empty)}>Loading the picture…</div>
      ) : (
        <img src={src} alt={`NYC DOT traffic camera at ${label}, now`} {...stylex.props(s.img)} />
      )}
      {at && state === "ok" ? (
        <figcaption {...stylex.props(s.cap)}>
          <i aria-hidden="true" {...stylex.props(s.dot)} />
          Live · {at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}
        </figcaption>
      ) : null}
    </figure>
  );
}

const s = stylex.create({
  fig: { margin: "8px 0 0" },
  img: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "352 / 240",
    objectFit: "cover",
    backgroundColor: color.void,
  },
  empty: {
    display: "grid",
    placeItems: "center",
    width: "100%",
    aspectRatio: "352 / 240",
    backgroundColor: color.void,
    color: color.fg3,
    fontSize: t.xs,
  },
  cap: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    marginTop: "4px",
    fontSize: t.xs,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
  },
  dot: { display: "inline-block", width: "6px", height: "6px", borderRadius: "50%", backgroundColor: color.fg },
});
