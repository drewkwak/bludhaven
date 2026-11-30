// One NYC DOT camera's picture. On a page it starts as one still, fetched once, with a Play live
// button (most visitors don't need it live, and every refresh costs a proxied request); once
// played it refreshes every 2 seconds while on screen, and pauses on its own after a few minutes.
// Each new still loads off screen first and swaps in when ready, so the picture never blinks to
// empty. A press on the picture opens it big and live, with the cameras nearby one key away. Shared by the map card, the
// building, place and business pages, and the plate-reader card.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { stillUrl } from "../../lib/traffic";

const EVERY_MS = 2000;
/** A phone held upright, where a wide picture is small unless it turns. */
const UPRIGHT = "@media (max-width: 899.98px) and (orientation: portrait)";
/** A picture left running pauses itself after this long, so a forgotten tab stops asking DOT. */
const AUTO_PAUSE_MS = 5 * 60_000;

export interface Shot {
  id: string;
  /** The camera's corner, as people read it ("5 Ave at 34 St"). */
  label: string;
  /** "120 m away", when it's one of several nearby. */
  away?: string;
}

/** Whether an element is on screen; true where the browser can't tell. */
function useOnScreen(el: React.RefObject<Element | null>) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const node = el.current;
    if (!node || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(([e]) => setOn(!!e?.isIntersecting));
    io.observe(node);
    return () => io.disconnect();
  }, [el]);
  return on;
}

/** The latest still of one camera while `playing`: its URL, whether it loads, and when it came.
 *  Nothing is asked for while the tab is hidden. */
function useLive(id: string, playing: boolean) {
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
        if (live && ++fails >= 3) setState("off");
      };
      img.src = next;
    };
    load();
    if (!playing) return () => void (live = false);
    const timer = setInterval(load, EVERY_MS);
    // Back to the tab: a fresh picture now, not up to 2 seconds later.
    const back = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [id, playing]);
  return { src, state, at };
}

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays from the start when `auto` (the big view someone opened; never under reduced motion), and
 *  pauses itself after a few minutes. */
function usePlaying(auto: boolean) {
  const [playing, setPlaying] = useState(() => auto && !reduced());
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setPlaying(false), AUTO_PAUSE_MS);
    return () => clearTimeout(t);
  }, [playing]);
  return [playing, setPlaying] as const;
}

const timeOf = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

function Caption({ at, playing, onToggle }: { at?: Date; playing: boolean; onToggle: () => void }) {
  return (
    <figcaption {...stylex.props(s.cap)}>
      <i aria-hidden="true" {...stylex.props(s.dot, !playing && s.dotOff)} />
      <span>
        {playing ? "Live" : "Still"}
        {at ? ` · ${timeOf(at)}` : ""}
      </span>
      <button type="button" aria-pressed={playing} onClick={onToggle} {...stylex.props(s.btn)}>
        {playing ? "Pause" : "Play live"}
      </button>
    </figcaption>
  );
}

export function LiveStill({ id, label, nearby }: { id: string; label: string; nearby?: readonly Shot[] }) {
  const [playing, setPlaying] = usePlaying(false);
  const [big, setBig] = useState(false);
  // Scrolled away, or open big (that view asks for its own): this one stops asking.
  const fig = useRef<HTMLElement>(null);
  const onScreen = useOnScreen(fig);
  const { src, state, at } = useLive(id, playing && onScreen && !big);
  const alt = `NYC DOT traffic camera at ${label}, ${playing ? "now" : "paused"}`;
  return (
    <figure ref={fig} {...stylex.props(s.fig)}>
      {state === "off" ? (
        <div {...stylex.props(s.empty)}>No picture from this camera right now.</div>
      ) : state === "loading" ? (
        <div {...stylex.props(s.empty)}>Loading the picture…</div>
      ) : (
        <button type="button" onClick={() => setBig(true)} title="Open the picture big" {...stylex.props(s.open)}>
          <img src={src} alt={alt} {...stylex.props(s.img)} />
          <span {...stylex.props(s.grow)}>Open big</span>
        </button>
      )}
      {state === "ok" && !playing ? (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play the camera at ${label} live`}
          {...stylex.props(s.play)}
        >
          <span aria-hidden="true">▶</span> Play live
        </button>
      ) : null}
      <Caption at={state === "ok" ? at : undefined} playing={playing} onToggle={() => setPlaying(!playing)} />
      {big ? (
        <BigView
          shots={nearby?.length ? nearby : [{ id, label }]}
          start={Math.max(0, nearby?.findIndex((x) => x.id === id) ?? 0)}
          onClose={() => setBig(false)}
        />
      ) : null}
    </figure>
  );
}

/** The picture big, in a modal: Escape or a press outside closes it; ← and → step through the cameras nearby. */
export function BigView({ shots, start, onClose }: { shots: readonly Shot[]; start: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(start);
  const [playing, setPlaying] = usePlaying(true);
  const shot = shots[i] ?? shots[0]!;
  const { src, state, at } = useLive(shot.id, playing);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!d.open) d.showModal();
    // Escape is the dialog's own close; marked handled so the page behind keeps its question.
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.stopPropagation();
      else if (e.key === "ArrowRight" && shots.length > 1) setI((x) => (x + 1) % shots.length);
      else if (e.key === "ArrowLeft" && shots.length > 1) setI((x) => (x - 1 + shots.length) % shots.length);
    };
    d.addEventListener("keydown", esc);
    return () => d.removeEventListener("keydown", esc);
  }, [shots.length]);
  const many = shots.length > 1;
  return (
    <dialog
      ref={ref}
      aria-label={`Traffic camera at ${shot.label}`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      {...stylex.props(s.dialog)}
    >
      <div {...stylex.props(s.bigHead)}>
        <span {...stylex.props(s.bigTitle)}>
          {shot.label}
          {shot.away ? <span {...stylex.props(s.away)}> · {shot.away}</span> : null}
        </span>
        {many ? (
          <span {...stylex.props(s.away)}>
            {i + 1} of {shots.length}
          </span>
        ) : null}
        <button type="button" autoFocus onClick={() => ref.current?.close()} {...stylex.props(s.btn)}>
          Close
        </button>
      </div>
      {state === "off" ? (
        <div {...stylex.props(s.empty, s.bigEmpty)}>No picture from this camera right now.</div>
      ) : state === "loading" ? (
        <div {...stylex.props(s.empty, s.bigEmpty)}>Loading the picture…</div>
      ) : (
        // On a phone held upright the picture turns sideways to fill the screen (QA-151); turning
        // the phone turns it back.
        <div {...stylex.props(s.bigWrap)}>
          <img
            src={src}
            alt={`NYC DOT traffic camera at ${shot.label}, ${playing ? "now" : "paused"}`}
            {...stylex.props(s.bigImg)}
          />
        </div>
      )}
      <div {...stylex.props(s.bigFoot)}>
        <Caption at={state === "ok" ? at : undefined} playing={playing} onToggle={() => setPlaying(!playing)} />
        {many ? (
          <span {...stylex.props(s.steps)}>
            <button
              type="button"
              onClick={() => setI((x) => (x - 1 + shots.length) % shots.length)}
              {...stylex.props(s.btn)}
            >
              ← Previous camera
            </button>
            <button type="button" onClick={() => setI((x) => (x + 1) % shots.length)} {...stylex.props(s.btn)}>
              Next camera →
            </button>
          </span>
        ) : null}
      </div>
      <p {...stylex.props(s.note)}>
        Live from NYC DOT, a new picture every 2 seconds. DOT publishes stills, not video, and doesn't record them.
      </p>
    </dialog>
  );
}

const s = stylex.create({
  fig: { margin: "8px 0 0", position: "relative" },
  play: {
    position: "absolute",
    left: "6px",
    top: "6px",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    paddingInline: "10px",
    paddingBlock: "6px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    backgroundColor: color.panel,
    color: color.fg,
    fontSize: t.sm,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  open: {
    display: "block",
    position: "relative",
    width: "100%",
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    cursor: "zoom-in",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  img: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "352 / 240",
    objectFit: "cover",
    backgroundColor: color.void,
  },
  grow: {
    position: "absolute",
    right: "6px",
    bottom: "6px",
    paddingInline: "6px",
    paddingBlock: "2px",
    fontSize: t.xs,
    color: color.fg,
    backgroundColor: color.panel,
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
  dotOff: { backgroundColor: color.fg3 },
  btn: {
    marginInlineStart: "auto",
    padding: 0,
    borderWidth: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    color: color.ice,
    fontSize: t.xs,
    cursor: "pointer",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  dialog: {
    width: { default: "min(960px, 94vw)", [UPRIGHT]: "100vw" },
    maxWidth: { default: null, [UPRIGHT]: "100vw" },
    height: { default: null, [UPRIGHT]: "100dvh" },
    maxHeight: { default: "94vh", [UPRIGHT]: "100dvh" },
    margin: { default: null, [UPRIGHT]: 0 },
    padding: "12px",
    backgroundColor: color.panel,
    color: color.fg,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    "::backdrop": { backgroundColor: color.void, opacity: 0.86 },
  },
  bigHead: { display: "flex", alignItems: "baseline", gap: "12px", marginBottom: "8px" },
  bigTitle: { fontWeight: t.w500, fontSize: t.md },
  away: { color: color.fg3, fontSize: t.sm, fontWeight: t.w400 },
  bigWrap: {
    position: "relative",
    overflow: "hidden",
    // The whole height left under the title, so the turned picture sits in the middle of it.
    height: { default: null, [UPRIGHT]: "calc(100dvh - 150px)" },
  },
  bigImg: {
    display: "block",
    width: { default: "100%", [UPRIGHT]: `min(calc(100dvh - 150px), calc((100vw - 24px) * ${352 / 240}))` },
    maxWidth: "none",
    height: "auto",
    maxHeight: { default: "78vh", [UPRIGHT]: "none" },
    objectFit: "contain",
    backgroundColor: color.void,
    position: { default: null, [UPRIGHT]: "absolute" },
    top: { default: null, [UPRIGHT]: "50%" },
    left: { default: null, [UPRIGHT]: "50%" },
    transform: { default: null, [UPRIGHT]: "translate(-50%, -50%) rotate(90deg)" },
  },
  bigEmpty: { aspectRatio: "352 / 240" },
  bigFoot: { display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" },
  steps: { display: "flex", gap: "16px", marginInlineStart: "auto" },
  note: { margin: "6px 0 0", fontSize: t.xs, color: color.fg3 },
});
