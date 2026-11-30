// The Restrooms layer: the city's public restrooms as dots colored for right now, its key in the
// map's corner and, for a tapped dot, a card with the restroom's state, today's hours, access and
// changing tables. Loaded only with the layer; reads the restrooms set once.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { openState, RESTROOM_KINDS, type RestroomSet } from "@bludhaven/schema/restrooms";
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import {
  accessText,
  changingText,
  restroomFeatures,
  rowAt,
  stateText,
  todayText,
  toneOf,
  wallOf,
} from "../../lib/restrooms";
import { useNyNow } from "../park/now";
import { pickRestroomAt, usePickedRestroom } from "./store";

/** The map calls this module needs (features/viewer/Stage passes its RentMap). */
export interface RestroomMap {
  setRestrooms(fc: object | null, picked?: number | null): void;
}

/** A list older than this is called out as possibly out of date. */
export const STALE_DAYS = 120;
export const CITY_LIST = "https://data.cityofnewyork.us/d/i7jb-7jku";

let pending: Promise<RestroomSet | undefined> | undefined;
/** The set, read once per page load. */
export function loadRestrooms(boot: Boot): Promise<RestroomSet | undefined> {
  pending ??= loadManifest(boot.root, boot.datasets, "restrooms")
    .then((m) => (m?.files?.set ? pubJson<RestroomSet>(m.files.set) : undefined))
    .catch(() => undefined)
    .then((s) => {
      if (!s) pending = undefined;
      return s;
    });
  return pending;
}

const PHONE = "(max-width: 899.98px)";
const phoneNow = () => matchMedia(PHONE).matches;
const onPhoneChange = (f: () => void) => {
  const q = matchMedia(PHONE);
  q.addEventListener("change", f);
  return () => q.removeEventListener("change", f);
};
/** On a phone the card leaves the short map for a sheet at the foot of the screen. */
function Sheet({ children }: { children: ReactNode }) {
  const phone = useSyncExternalStore(onPhoneChange, phoneNow, () => false);
  return phone ? createPortal(children, document.body) : <>{children}</>;
}

export const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export function Restrooms({
  boot,
  m,
  under,
  keyless = false,
}: {
  boot: Boot;
  m: RestroomMap;
  under: boolean;
  keyless?: boolean;
}) {
  const [set, setSet] = useState<RestroomSet | null | undefined>(undefined);
  const picked = usePickedRestroom();
  const now = useNyNow();
  useEffect(() => {
    let live = true;
    void loadRestrooms(boot).then((s) => {
      if (!live) return;
      setSet(s ?? null);
      // A building page's link names the restroom by its place: #rr=lon,lat.
      const h = /(?:^#|&)rr=(-?[\d.]+),(-?[\d.]+)/.exec(location.hash);
      if (s && h) pickRestroomAt(rowAt(s.rows, Number(h[1]), Number(h[2])));
    });
    return () => {
      live = false;
    };
  }, [boot]);
  const at = now ? wallOf(now) : null;
  const fc = useMemo(() => (set && at ? restroomFeatures(set.rows, at) : null), [set, at?.dow, at?.min, at?.month]);
  useEffect(() => {
    if (fc) m.setRestrooms(fc, picked);
  }, [m, fc, picked]);
  useEffect(
    () => () => {
      m.setRestrooms(null);
      pickRestroomAt(null);
    },
    [m],
  );
  useEffect(() => {
    if (picked == null) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      pickRestroomAt(null);
    };
    addEventListener("keydown", esc, true);
    return () => removeEventListener("keydown", esc, true);
  }, [picked]);
  const counts = useMemo(() => {
    const c = [0, 0, 0, 0];
    if (set && at) for (const r of set.rows) c[toneOf(openState(r, at))]!++;
    return c;
  }, [set, at?.dow, at?.min, at?.month]);
  const row = set && picked != null ? set.rows[picked] : undefined;
  const stale = set ? (Date.now() - Date.parse(`${set.as_of}T12:00:00Z`)) / 86_400_000 > STALE_DAYS : false;
  return (
    <>
      {/* With the layer on alone the side panel (RestroomList) is the key, so the map stays clear. */}
      {keyless ? null : (
        <aside aria-label="Public restrooms" {...stylex.props(k.key, under && k.keyUnder, !!row && k.keyBehind)}>
          <div {...stylex.props(k.head)}>
            <span {...stylex.props(k.title)}>Public restrooms</span>
            {set ? <span {...stylex.props(k.n, k.wide)}>{set.rows.length.toLocaleString("en-US")}</span> : null}
            {/* A phone's map is short: one line, the rest is a tap away. */}
            {set ? <span {...stylex.props(k.n, k.narrow)}>{counts[0]!.toLocaleString("en-US")} open now</span> : null}
          </div>
          {set === null ? (
            <p {...stylex.props(k.note)}>The restroom list didn't load. Try again in a minute.</p>
          ) : !set ? (
            <p {...stylex.props(k.note)}>Loading…</p>
          ) : (
            <>
              <ul {...stylex.props(k.tones)}>
                {(["Open now", "Can't tell", "Closed now", "Listed closed"] as const).map((label, i) => (
                  <li key={label} {...stylex.props(k.tone)}>
                    <i aria-hidden="true" {...stylex.props(k.dot, DOT[i])} />
                    {label}
                    <span {...stylex.props(k.n)}>{counts[i]!.toLocaleString("en-US")}</span>
                  </li>
                ))}
              </ul>
              <p {...stylex.props(k.note, k.noteKey)}>
                <a href={CITY_LIST} target="_blank" rel="noopener" {...stylex.props(k.a)}>
                  City list
                </a>
                , {day(set.as_of)}
                {stale ? ". May be out of date" : ""}. Hours as posted.
              </p>
            </>
          )}
        </aside>
      )}
      {row && at ? (
        <Sheet>
          <div role="dialog" aria-label={row[2]} {...stylex.props(k.card)}>
            <div {...stylex.props(k.head)}>
              <span {...stylex.props(k.name)}>{row[2]}</span>
              <button type="button" aria-label="Close" onClick={() => pickRestroomAt(null)} {...stylex.props(k.close)}>
                Close
              </button>
            </div>
            <p {...stylex.props(k.sub)}>{[RESTROOM_KINDS[row[3]], row[4]].filter(Boolean).join(" · ")}</p>
            {(() => {
              const st = openState(row, at);
              const tn = toneOf(st);
              return <p {...stylex.props(k.state, STATE[tn])}>{stateText(st, at)}</p>;
            })()}
            <dl {...stylex.props(k.facts)}>
              <dt {...stylex.props(k.dt)}>Today</dt>
              <dd {...stylex.props(k.dd)}>{todayText(row, at) ?? "Not listed"}</dd>
              {!row[7] && row[8] ? (
                <>
                  <dt {...stylex.props(k.dt)}>Posted</dt>
                  <dd {...stylex.props(k.dd)}>{row[8]}</dd>
                </>
              ) : null}
              <dt {...stylex.props(k.dt)}>Access</dt>
              <dd {...stylex.props(k.dd)}>{accessText(row)}</dd>
              <dt {...stylex.props(k.dt)}>Changing table</dt>
              <dd {...stylex.props(k.dd)}>{changingText(row)}</dd>
              {row[12] ? (
                <>
                  <dt {...stylex.props(k.dt)}>Note</dt>
                  <dd {...stylex.props(k.dd)}>{row[12]}</dd>
                </>
              ) : null}
            </dl>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${row[1]},${row[0]}&travelmode=walking`}
              target="_blank"
              rel="noopener"
              {...stylex.props(k.a)}
            >
              Walking directions
            </a>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

const k = stylex.create({
  head: { display: "flex", alignItems: "baseline", gap: space.s2, justifyContent: "space-between" },
  title: { fontWeight: t.w500, color: color.fg },
  name: { fontWeight: t.w600, color: color.fg, fontSize: t.md },
  n: { marginInlineStart: "auto", color: color.fg3, fontVariantNumeric: "tabular-nums", fontSize: t.xs },
  sub: { margin: 0, color: color.fg3, fontSize: t.xs },
  state: { margin: 0, fontWeight: t.w600 },
  open: { color: color.better },
  unsure: { color: color.typical },
  shut: { color: color.fg2 },
  tones: {
    listStyle: "none",
    margin: 0,
    marginTop: space.s1,
    padding: 0,
    display: { default: "grid", [media.phone]: "none" },
    gap: space.s0,
  },
  tone: { display: "flex", alignItems: "center", gap: space.s2, color: color.fg2, fontSize: t.xs },
  dot: {
    display: "inline-block",
    width: space.s2,
    height: space.s2,
    borderRadius: "50%",
    flexShrink: 0,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.void,
  },
  dOpen: { backgroundColor: color.better },
  dUnsure: { backgroundColor: color.typical },
  dShut: { backgroundColor: color.fg3 },
  dListed: { backgroundColor: color.void, borderColor: color.fg3 },
  note: { margin: 0, marginTop: space.s1, fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  a: {
    color: color.ice,
    fontSize: t.sm,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: space.s0,
  },
  facts: {
    margin: 0,
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    columnGap: space.s3,
    rowGap: space.s1,
    fontSize: t.sm,
  },
  dt: { color: color.fg3 },
  dd: { margin: 0, color: color.fg2, overflowWrap: "anywhere", whiteSpace: "pre-line" },
  close: {
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "none",
    padding: 0,
    minHeight: layout.hit,
    color: color.fg3,
    fontSize: t.sm,
    cursor: "pointer",
    flexShrink: 0,
    textDecoration: { default: "none", ":hover": "underline" },
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },
  card: {
    // Under the map's buttons on a wide screen; a sheet at the foot of the screen on a phone, where
    // the map is too short to hold it.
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
  noteKey: { display: { default: "block", [media.phone]: "none" } },
  wide: { display: { default: null, [media.phone]: "none" } },
  narrow: { display: { default: "none", [media.phone]: "inline" } },
  /** A phone's map is short: the key steps aside while a card is open. */
  keyBehind: { display: { default: null, [media.phone]: "none" } },
  key: {
    position: "absolute",
    zIndex: 4,
    right: space.s3,
    bottom: {
      default: `calc(${layout.strip} + ${space.s3})`,
      [media.phone]: `calc(${layout.stripTouch} + ${space.s3})`,
    },
    minWidth: layout.lanes0,
    maxWidth: layout.rail,
    backgroundColor: color.panel,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    fontSize: t.sm,
  },
  keyUnder: {
    bottom: {
      default: `calc(${layout.strip} + ${layout.legend} + ${space.s3})`,
      [media.phone]: `calc(${layout.stripTouch} + ${layout.legend} + ${space.s3})`,
    },
  },
});
const DOT = [k.dOpen, k.dUnsure, k.dShut, k.dListed];
const STATE = [k.open, k.unsure, k.shut, k.shut];
