// The Subway layer's key and the card a tapped station opens (ADR 0033 addendum): the station's
// name, its lines as route bullets (pointing at one lights that line on the map) and its next
// trains, live from the MTA. Loaded only with the layer.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { bulletOf, distinctLines } from "../../lib/subway";
import type { MapStation } from "../../lib/subwayMap";
import { RouteBullet } from "./RouteBullet";
import { NextTrains } from "./SubwayPanel";
import { Trip, type TripFiles } from "./Trip";
import { MapCard } from "../shell/MapCard";
import { Docked } from "../shell/KeyDock";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

export function SubwayMap({
  stations,
  open,
  failed,
  walk,
  trip,
  onLine,
  onClose,
}: {
  stations?: number;
  open: MapStation | null;
  /** Minutes on foot to the open station, when a building page linked here (#walk=); else none. */
  walk?: number;
  failed: boolean;
  /** Where a trip asked about starts (#from=), to plan it from in the card. */
  trip?: { from: [number, number]; files: TripFiles };
  /** A line group pointed at in the card, to light on the map; null when the pointer leaves. */
  onLine: (group: string | null) => void;
  onClose: () => void;
}) {
  return (
    <>
      <Docked>
      <aside aria-label={msg.side_sub_map()} {...stylex.props(k.key, k.docked, !!open && k.keyBehind)}>
        <div {...stylex.props(k.head, k.wide)}>
          <span {...stylex.props(k.title)}>{msg.side_sub_title()}</span>{" "}
          {stations ? <span {...stylex.props(k.n)}>{msg.side_sub_stations({ n: stations.toLocaleString(intlLocale()) })}</span> : null}
        </div>
        <p {...stylex.props(k.note)}>
          {failed
            ? msg.side_sub_map_failed()
            : stations == null
              ? msg.side_sub_drawing()
              : (
                  <>
                    <span {...stylex.props(k.wide)}>{msg.side_sub_tap_wide()}</span>
                    <span {...stylex.props(k.narrow)}>{msg.side_sub_tap_narrow()}</span>
                  </>
                )}
        </p>
      </aside>
      </Docked>
      {open ? (
        <MapCard label={msg.side_sub_next_at({ name: open.n })} onClose={onClose} head={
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
        }>
          {trip ? <Trip from={trip.from} files={trip.files} /> : null}
          <NextTrains key={open.id} c={open} {...(walk ? { walk } : {})} />
        </MapCard>
      ) : null}
    </>
  );
}

const k = stylex.create({
  head: { display: "flex", alignItems: "center", gap: space.s2, justifyContent: "space-between" },
  title: { fontWeight: t.w500, color: color.fg },
  lines: { display: "flex", flexWrap: "wrap", gap: space.s0 },
  n: { marginInlineStart: "auto", color: color.fg3, fontVariantNumeric: "tabular-nums", fontSize: t.xs },
  note: { margin: 0, marginTop: space.s1, fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  /** A phone's map is short: the key steps aside while a station card is open. */
  keyBehind: { display: { default: null, [media.phone]: "none" } },
  // In the map's key dock (features/shell/KeyDock), which places it.
  docked: { position: "static", left: "auto", right: "auto", top: "auto", bottom: "auto", maxWidth: "100%", flexShrink: 0, pointerEvents: "auto" },
  /** Desktop only: on a phone the key is one short line, so several overlays' keys fit the short map. */
  wide: { display: { default: null, [media.phone]: "none" } },
  narrow: { display: { default: "none", [media.phone]: "inline" } },
  key: {
    position: "absolute",
    zIndex: 4,
    right: space.s3,
    // On a phone the key sat over the middle of the short map and hid the stations under it.
    top: { default: "auto", [media.phone]: space.s3 },
    bottom: {
      default: `calc(${layout.strip} + ${space.s3})`,
      [media.phone]: "auto",
    },
    maxWidth: { default: layout.rail, [media.phone]: "45%" },
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.edge2,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    fontSize: t.sm,
  },
});
