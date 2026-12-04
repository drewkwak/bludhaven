// The Help layer: free help from the city's own lists (food, health, shelter, benefits, Wi-Fi, pets,
// legal, public restrooms) as dots colored by kind, ringed when closed right now; its key in the
// map's key dock with the kind chips; and, for a tapped dot, a card with the place's state, today's
// hours and how to reach it. Loaded only with the layer; reads the help and restrooms sets once.
import * as stylex from "@stylexjs/stylex";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { openState, RESTROOM_KINDS, type RestroomSet } from "@bludhaven/schema/restrooms";
import { HELP_KINDS, dayIntervals, type HelpSet } from "@bludhaven/schema/help";
import { helpKind, helpNote, helpWord } from "../../lib/helpWords";
import { help as HELP_COLOR } from "@bludhaven/ui/tokens/help";
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { accessText, changingText, rowAt, stateText, todayText, toneOf, wallOf } from "../../lib/restrooms";
import { HELP_ID, helpFeatures, helpPoints, helpTimeOf, RESTROOMS, type HelpPoint } from "../../lib/help";
import { span } from "../../lib/asp";
import { useNyNow } from "../park/now";
import { pickRestroomAt, usePickedRestroom } from "./store";
import { toggleHelpKind, setHelpKinds, useHelpKinds } from "./kinds";
import { MapCard } from "../shell/MapCard";
import { Docked } from "../shell/KeyDock";
import { intlLocale, localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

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

let pendingHelp: Promise<HelpSet | undefined> | undefined;
/** The help set, read once per page load; undefined until the pipeline has published one. */
export function loadHelp(boot: Boot): Promise<HelpSet | undefined> {
  if (!boot.root.datasets.help) return Promise.resolve(undefined);
  pendingHelp ??= loadManifest(boot.root, boot.datasets, "help")
    .then((m) => (m?.files?.set ? pubJson<HelpSet>(m.files.set) : undefined))
    .catch(() => undefined)
    .then((s) => {
      if (!s) pendingHelp = undefined;
      return s;
    });
  return pendingHelp;
}

/** Both sets and every point's state now, for the layer and its panel. */
export function useHelpPoints(boot: Boot): {
  points: HelpPoint[] | null;
  help: HelpSet | null;
  rr: RestroomSet | null;
  failed: boolean;
} {
  const [sets, setSets] = useState<{ help: HelpSet | null; rr: RestroomSet | null } | null>(null);
  const now = useNyNow();
  useEffect(() => {
    let live = true;
    void Promise.all([loadHelp(boot), loadRestrooms(boot)]).then(
      ([help, rr]) => live && setSets({ help: help ?? null, rr: rr ?? null }),
    );
    return () => {
      live = false;
    };
  }, [boot]);
  const at = now ? helpTimeOf(now) : null;
  const points = useMemo(
    () => (sets && at ? helpPoints(sets.help, sets.rr, at) : null),
    [sets, at?.dow, at?.min, at?.date],
  );
  return { points, help: sets?.help ?? null, rr: sets?.rr ?? null, failed: !!sets && !sets.help && !sets.rr };
}

/** The kind chips: every kind with its count; a tap shows that kind alone, then adds or removes kinds. */
export function KindChips({ points }: { points: readonly HelpPoint[] | null }) {
  const kinds = useHelpKinds();
  const counts = useMemo(() => {
    const c = HELP_KINDS.map(() => 0);
    for (const p of points ?? []) if (!p.small) c[p.kind]!++;
    return c;
  }, [points]);
  const all = kinds.size === HELP_KINDS.length;
  return (
    <div role="group" aria-label={msg.side_help_kinds()} {...stylex.props(k.chips)}>
      <button
        type="button"
        aria-pressed={all}
        onClick={() => setHelpKinds(HELP_KINDS.map((_, i) => i))}
        {...stylex.props(k.chip, all && k.chipOn)}
      >
        {msg.side_all()}
      </button>
      {HELP_KINDS.map((kind, i) => {
        // A kind with no places yet (its list isn't published) isn't offered.
        if (!counts[i]) return null;
        const on = !all && kinds.has(i);
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={on}
            disabled={!counts[i]}
            onClick={() => toggleHelpKind(i, HELP_KINDS.length)}
            {...stylex.props(k.chip, on && k.chipOn, !counts[i] && k.chipNone)}
          >
            <i
              aria-hidden="true"
              {...stylex.props(k.swatch)}
              style={{
                backgroundColor: kinds.has(i) ? HELP_COLOR.kind[i] : undefined,
                borderColor: HELP_COLOR.kind[i],
              }}
            />
            {helpKind(kind)}
            <span {...stylex.props(k.n)}>{counts[i]!.toLocaleString(intlLocale())}</span>
          </button>
        );
      })}
    </div>
  );
}

export const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(intlLocale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * The tapped place, ready to show: a name for the heading and the card's body (state, today's hours,
 * how to reach it). The map shows it as a card when the side panel is about another measure; with the
 * layer on alone, the side panel shows it (features/help/HelpList), so nothing covers the map.
 */
export function usePickedPlace(boot: Boot): { label: string; name: string; body: ReactNode } | null {
  const { points, help, rr } = useHelpPoints(boot);
  const picked = usePickedRestroom();
  const now = useNyNow();
  const at = now ? helpTimeOf(now) : null;
  const room = rr && picked != null && picked < HELP_ID ? rr.rows[picked] : undefined;
  const place = help && picked != null && picked >= HELP_ID ? help.rows[picked - HELP_ID] : undefined;
  const point = picked != null ? points?.find((p) => p.id === picked) : undefined;
  const walk = (lat: number, lon: number) => (
    <a
      href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`}
      target="_blank"
      rel="noopener"
      {...stylex.props(k.a)}
    >
      {msg.side_help_walk()}
    </a>
  );
  if (room && now) {
    const w = wallOf(now);
    const st = openState(room, w);
    return {
      label: msg.side_help_restroom_at({ name: room[2] }),
      name: room[2],
      body: (
        <div {...stylex.props(k.card)}>
          <p {...stylex.props(k.sub)}>{[RESTROOM_KINDS[room[3]] && helpWord(RESTROOM_KINDS[room[3]]!), room[4]].filter(Boolean).join(" · ")}</p>
          <p {...stylex.props(k.state, STATE[toneOf(st)])}>{stateText(st, w)}</p>
          <dl {...stylex.props(k.facts)}>
            <dt {...stylex.props(k.dt)}>{msg.side_help_today()}</dt>
            <dd {...stylex.props(k.dd)}>{todayText(room, w) ?? msg.side_help_not_listed()}</dd>
            {!room[7] && room[8] ? (
              <>
                <dt {...stylex.props(k.dt)}>{msg.side_help_posted()}</dt>
                <dd {...stylex.props(k.dd)}>{room[8]}</dd>
              </>
            ) : null}
            <dt {...stylex.props(k.dt)}>
              <span aria-hidden="true" {...stylex.props(k.icon)}>
                {"\u267F\uFE0E"}
              </span>
              {msg.side_help_wheelchair()}
            </dt>
            <dd {...stylex.props(k.dd)}>{accessText(room)}</dd>
            <dt {...stylex.props(k.dt)}>{msg.side_help_changing()}</dt>
            <dd {...stylex.props(k.dd)}>{changingText(room)}</dd>
            {room[12] ? (
              <>
                <dt {...stylex.props(k.dt)}>{msg.side_help_note()}</dt>
                <dd {...stylex.props(k.dd)}>{room[12]}</dd>
              </>
            ) : null}
          </dl>
          {walk(room[1], room[0])}
        </div>
      ),
    };
  }
  if (place && help && point && at)
    return {
      label: `${point.sub}: ${place[4]}`,
      name: place[4],
      body: (
        <div {...stylex.props(k.card)}>
          <p {...stylex.props(k.sub)}>
            {helpKind(HELP_KINDS[place[2]] ?? "food")} · {point.sub}
          </p>
          <p {...stylex.props(k.state, STATE[point.tone])}>{point.state}</p>
          <dl {...stylex.props(k.facts)}>
            {(place[8] ?? [])
              .filter((sc) => sc.week)
              .map((sc, i) => {
                const today = dayIntervals(sc, at);
                return (
                  <Fragment key={i}>
                    <dt {...stylex.props(k.dt)}>{sc.what ? msg.side_help_what_today({ what: helpWord(sc.what) }) : msg.side_help_today()}</dt>
                    <dd {...stylex.props(k.dd)}>
                      {today.length ? today.map(([o, c]) => span(o, c)).join(", ") : msg.side_help_closed_today()}
                    </dd>
                  </Fragment>
                );
              })}
            {place[9] ? (
              <>
                <dt {...stylex.props(k.dt)}>{msg.side_help_posted()}</dt>
                <dd {...stylex.props(k.dd)}>{place[9]}</dd>
              </>
            ) : null}
            {place[5] ? (
              <>
                <dt {...stylex.props(k.dt)}>{msg.side_help_address()}</dt>
                <dd {...stylex.props(k.dd)}>{place[5]}</dd>
              </>
            ) : null}
            {place[6] ? (
              <>
                <dt {...stylex.props(k.dt)}>{msg.side_help_phone()}</dt>
                <dd {...stylex.props(k.dd)}>
                  <a href={localHref(`tel:${place[6].replace(/[^\d]/g, "")}`)} {...stylex.props(k.a)}>
                    {place[6]}
                  </a>
                </dd>
              </>
            ) : null}
            {place[10] ? (
              <>
                <dt {...stylex.props(k.dt)}>{msg.side_help_offers()}</dt>
                <dd {...stylex.props(k.dd)}>{helpNote(place[10])}</dd>
              </>
            ) : null}
            <dt {...stylex.props(k.dt)}>{msg.side_help_source()}</dt>
            <dd {...stylex.props(k.dd)}>
              <a href={localHref(help.srcs[place[12]]?.url)} target="_blank" rel="noopener" {...stylex.props(k.a)}>
                {help.srcs[place[12]]?.name}
              </a>
              {help.srcs[place[12]] ? `, ${day(help.srcs[place[12]]!.as_of)}` : ""}
            </dd>
          </dl>
          {place[7] ? (
            <a href={localHref(place[7])} target="_blank" rel="noopener" {...stylex.props(k.a)}>
              {msg.side_help_website()}
            </a>
          ) : null}
          {walk(place[1], place[0])}
        </div>
      ),
    };
  return null;
}

export function Help({
  boot,
  m,
  keyless = false,
  restroomsOnly = false,
  listed = false,
}: {
  boot: Boot;
  m: RestroomMap;
  keyless?: boolean;
  /** The side panel's free help list is up and shows the tapped place itself (features/help/HelpList). */
  listed?: boolean;
  /** A link from before free help (layers=restrooms): it asked for restrooms, so show those alone. */
  restroomsOnly?: boolean;
}) {
  useEffect(() => {
    if (restroomsOnly && !/(?:^#|&)hk=/.test(location.hash)) setHelpKinds([RESTROOMS]);
  }, [restroomsOnly]);
  const { points, rr, failed } = useHelpPoints(boot);
  const picked = usePickedRestroom();
  const kinds = useHelpKinds();
  useEffect(() => {
    if (!rr) return;
    // A building page's link names the restroom by its place: #rr=lon,lat.
    const h = /(?:^#|&)rr=(-?[\d.]+),(-?[\d.]+)/.exec(location.hash);
    if (h) pickRestroomAt(rowAt(rr.rows, Number(h[1]), Number(h[2])));
  }, [rr]);
  const fc = useMemo(() => (points ? helpFeatures(points, kinds) : null), [points, kinds]);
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
  const open = useMemo(
    () => (points ? points.filter((p) => kinds.has(p.kind) && !p.small && p.tone === 0).length : 0),
    [points, kinds],
  );
  const shown = usePickedPlace(boot);
  return (
    <>
      {/* With the layer on alone the side panel (HelpList) is the key, so the map stays clear. */}
      {keyless ? null : (
        <Docked>
          <aside aria-label={msg.side_help_title()} {...stylex.props(k.key, !!shown && k.keyBehind)}>
            <div {...stylex.props(k.head)}>
              <span {...stylex.props(k.title)}>{msg.side_help_title()}</span>
              {points ? <span {...stylex.props(k.n)}>{msg.side_help_open_now({ n: open.toLocaleString(intlLocale()) })}</span> : null}
            </div>
            {failed ? (
              <p {...stylex.props(k.note)}>{msg.side_help_failed()}</p>
            ) : !points ? (
              <p {...stylex.props(k.note)}>{msg.side_loading()}</p>
            ) : (
              <>
                <div {...stylex.props(k.wide)}>
                  <KindChips points={points} />
                </div>
                <p {...stylex.props(k.note, k.noteKey)}>{msg.side_help_ring()}</p>
              </>
            )}
          </aside>
        </Docked>
      )}
      {shown && !listed ? (
        <MapCard
          label={shown.label}
          onClose={() => pickRestroomAt(null)}
          head={<span {...stylex.props(k.name)}>{shown.name}</span>}
        >
          {shown.body}
        </MapCard>
      ) : null}
    </>
  );
}

const k = stylex.create({
  chips: { display: "flex", flexWrap: "wrap", gap: space.s1, marginTop: space.s2 },
  chip: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    minHeight: layout.hit,
    paddingInline: space.s2,
    borderRadius: shape.round, cornerShape: "round", borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: { default: "transparent", ":hover": color.raise },
    color: color.fg2,
    fontSize: t.xs,
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },
  chipOn: { boxShadow: depth.lift, backgroundColor: color.select, borderColor: color.edge2, color: color.fg },
  chipNone: { color: color.fg3, cursor: "default", opacity: 0.5 },
  swatch: {
    display: "inline-block",
    width: space.s2,
    height: space.s2,
    borderRadius: "50%", cornerShape: "round",
    borderWidth: shape.border,
    borderStyle: "solid",
    flexShrink: 0,
  },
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
    borderRadius: "50%", cornerShape: "round",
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
  icon: { marginInlineEnd: space.s1, color: color.fg2 },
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
  card: { display: "grid", gap: space.s2, fontSize: t.sm },
  noteKey: { display: { default: "block", [media.phone]: "none" } },
  wide: { display: { default: null, [media.phone]: "none" } },
  narrow: { display: { default: "none", [media.phone]: "inline" } },
  /** A phone's map is short: the key steps aside while a card is open. */
  keyBehind: { display: { default: null, [media.phone]: "none" } },
  key: {
    flexShrink: 0,
    pointerEvents: "auto",
    minWidth: layout.lanes0,
    maxWidth: "100%",
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.edge2,
    paddingBlock: space.s2,
    paddingInline: space.s3,
    fontSize: t.sm,
  },
});
const STATE = [k.open, k.unsure, k.shut, k.shut];
