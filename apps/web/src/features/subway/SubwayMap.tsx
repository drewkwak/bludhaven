// The Subway layer's key and the card a tapped station opens (ADR 0033 addendum): the station's
// name, its lines as route bullets (pointing at one lights that line on the map) and its next
// trains, live from the MTA. Loaded only with the layer.
import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { bulletOf, distinctLines } from "../../lib/subway";
import type { MapStation } from "../../lib/subwayMap";
import { RouteBullet } from "./RouteBullet";
import { NextTrains } from "./SubwayPanel";

const PHONE = "(max-width: 899.98px)";
const phoneNow = () => matchMedia(PHONE).matches;
const onPhoneChange = (f: () => void) => {
  const q = matchMedia(PHONE);
  q.addEventListener("change", f);
  return () => q.removeEventListener("change", f);
};

/** On a phone the card leaves the map's box for the page's (the map is too short to hold it, QA-256). */
function Sheet({ children }: { children: ReactNode }) {
  const phone = useSyncExternalStore(onPhoneChange, phoneNow, () => false);
  return phone ? createPortal(children, document.body) : <>{children}</>;
}

export function SubwayMap({
  stations,
  open,
  failed,
  walk,
  onLine,
  onClose,
}: {
  stations?: number;
  open: MapStation | null;
  /** Minutes on foot to the open station, when a building page linked here (#walk=); else none. */
  walk?: number;
  failed: boolean;
  /** A line group pointed at in the card, to light on the map; null when the pointer leaves. */
  onLine: (group: string | null) => void;
  onClose: () => void;
}) {
  return (
    <>
      <aside aria-label="Subway map" {...stylex.props(k.key, !!open && k.keyBehind)}>
        <div {...stylex.props(k.head)}>
          <span {...stylex.props(k.title)}>Subway</span>
          {stations ? <span {...stylex.props(k.n)}>{stations.toLocaleString("en-US")} stations</span> : null}
        </div>
        <p {...stylex.props(k.note)}>
          {failed
            ? "The subway map didn't load. Try again in a minute."
            : stations == null
              ? "Drawing the lines…"
              : "Tap a station for its next trains. Lines follow the MTA's published routes."}
        </p>
      </aside>
      {open ? (
        <Sheet>
          <div role="dialog" aria-label={`Next trains at ${open.n}`} {...stylex.props(k.card)}>
            <div {...stylex.props(k.head)}>
              <span {...stylex.props(k.lines)} onMouseLeave={() => onLine(null)}>
                {distinctLines(open.r.split(" ")).map((r) => (
                  <span
                    key={r}
                    onMouseEnter={() => onLine(bulletOf(r).group)}
                    onFocus={() => onLine(bulletOf(r).group)}
                    onBlur={() => onLine(null)}
                    tabIndex={0}
                  >
                    <RouteBullet route={r} />
                  </span>
                ))}
              </span>
              <button type="button" aria-label="Close" onClick={onClose} {...stylex.props(k.close)}>
                Close
              </button>
            </div>
            <NextTrains key={open.id} c={open} {...(walk ? { walk } : {})} />
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

const k = stylex.create({
  head: { display: "flex", alignItems: "center", gap: space.s2, justifyContent: "space-between" },
  title: { fontWeight: t.w500, color: color.fg },
  lines: { display: "flex", flexWrap: "wrap", gap: space.s0 },
  n: { marginInlineStart: "auto", color: color.fg3, fontVariantNumeric: "tabular-nums", fontSize: t.xs },
  close: {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    color: color.fg3,
    fontSize: t.sm,
    cursor: "pointer",
    textDecoration: { default: "none", ":hover": "underline" },
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },
  note: { margin: 0, marginTop: space.s1, fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  card: {
    // Under the map's Live and Subway buttons. On a phone the map is short (about 190 px at 390
    // wide), too short to hold the card (QA-256), so the card is a sheet over the bottom half of the
    // screen, below the map, and the station stays in view above it.
    position: { default: "absolute", [media.phone]: "fixed" },
    zIndex: { default: 6, [media.phone]: 40 },
    left: { default: space.s3, [media.phone]: 0 },
    top: { default: `calc(${space.s3} + ${layout.row} + ${space.s2})`, [media.phone]: "auto" },
    bottom: { default: "auto", [media.phone]: 0 },
    width: { default: layout.dossierNarrow, [media.phone]: "100%" },
    maxHeight: { default: `calc(100% - ${layout.row} - 4 * ${space.s3})`, [media.phone]: "50dvh" },
    overflowY: "auto",
    backgroundColor: color.panel,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    fontSize: t.sm,
    display: "grid",
    gap: space.s2,
  },
  /** A phone's map is short: the key steps aside while a station card is open. */
  keyBehind: { display: { default: null, [media.phone]: "none" } },
  key: {
    position: "absolute",
    zIndex: 4,
    right: space.s3,
    bottom: {
      default: `calc(${layout.strip} + ${space.s3})`,
      [media.phone]: `calc(${layout.stripTouch} + ${space.s3})`,
    },
    maxWidth: layout.rail,
    backgroundColor: color.panel,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    fontSize: t.sm,
  },
});
