// Help layer: free city resources (food, health, shelter, benefits, Wi-Fi, pets, legal, restrooms).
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
import { useNyNow } from "../park/store";
import { pickRestroomAt, usePickedRestroom } from "./store";
import { toggleHelpKind, setHelpKinds, useHelpKinds } from "./kinds";
import { MapCard } from "../shell/MapCard";
import { Docked } from "../shell/KeyDock";
import { intlLocale, localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

export interface RestroomMap { setRestrooms(fc: object | null, picked?: number | null): void; }
export const CITY_LIST = "https://data.cityofnewyork.us/d/i7jb-7jku";

function onceSet<T>(name: "restrooms" | "help", guard?: (b: Boot) => boolean) {
  let pending: Promise<T | undefined> | undefined;
  return (boot: Boot): Promise<T | undefined> => {
    if (guard && !guard(boot)) return Promise.resolve(undefined);
    return (pending ??= loadManifest(boot.root, boot.datasets, name)
      .then((m) => (m?.files?.set ? pubJson<T>(m.files.set) : undefined))
      .catch(() => undefined)
      .then((s) => (s ? s : (pending = undefined))));
  };
}

export const loadRestrooms = onceSet<RestroomSet>("restrooms");
export const loadHelp = onceSet<HelpSet>("help", (b) => !!b.root.datasets.help);

export function useHelpPoints(boot: Boot): { points: HelpPoint[] | null; help: HelpSet | null; rr: RestroomSet | null; failed: boolean } {
  const [sets, setSets] = useState<{ help: HelpSet | null; rr: RestroomSet | null } | null>(null);
  const now = useNyNow();
  useEffect(() => {
    let live = true;
    void Promise.all([loadHelp(boot), loadRestrooms(boot)]).then(([help, rr]) => live && setSets({ help: help ?? null, rr: rr ?? null }));
    return () => { live = false; };
  }, [boot]);
  const at = now ? helpTimeOf(now) : null;
  const points = useMemo(() => (sets && at ? helpPoints(sets.help, sets.rr, at) : null), [sets, at?.dow, at?.min, at?.date]);
  return { points, help: sets?.help ?? null, rr: sets?.rr ?? null, failed: !!sets && !sets.help && !sets.rr };
}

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
      <button type="button" aria-pressed={all} onClick={() => setHelpKinds(HELP_KINDS.map((_, i) => i))} {...stylex.props(k.chip, all && k.chipOn)}>
        {msg.side_all()}
      </button>
      {HELP_KINDS.map((kind, i) => {
        if (!counts[i]) return null;
        const on = !all && kinds.has(i);
        return (
          <button key={kind} type="button" aria-pressed={on} onClick={() => toggleHelpKind(i, HELP_KINDS.length)} {...stylex.props(k.chip, on && k.chipOn)}>
            <i aria-hidden="true" {...stylex.props(k.swatch)} style={{ backgroundColor: kinds.has(i) ? HELP_COLOR.kind[i] : undefined, borderColor: HELP_COLOR.kind[i] }} />
            {helpKind(kind)}
            <span {...stylex.props(k.n)}>{counts[i].toLocaleString(intlLocale())}</span>
          </button>
        );
      })}
    </div>
  );
}

export const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(intlLocale(), { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

const Facts = ({ rows }: { rows: (readonly [ReactNode, ReactNode] | null | false | undefined)[] }) => (
  <dl {...stylex.props(k.facts)}>
    {rows.map((r, i) => r ? (
      <Fragment key={i}>
        <dt {...stylex.props(k.dt)}>{r[0]}</dt>
        <dd {...stylex.props(k.dd)}>{r[1]}</dd>
      </Fragment>
    ) : null)}
  </dl>
);

const walkLink = (lat: number, lon: number) => (
  <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`} target="_blank" rel="noopener" {...stylex.props(k.a)}>
    {msg.side_help_walk()}
  </a>
);

export function usePickedPlace(boot: Boot): { label: string; name: string; body: ReactNode } | null {
  const { points, help, rr } = useHelpPoints(boot);
  const picked = usePickedRestroom();
  const now = useNyNow();
  const at = now ? helpTimeOf(now) : null;
  const room = rr && picked != null && picked < HELP_ID ? rr.rows[picked] : undefined;
  const place = help && picked != null && picked >= HELP_ID ? help.rows[picked - HELP_ID] : undefined;
  const point = picked != null ? points?.find((p) => p.id === picked) : undefined;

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
          <Facts rows={[
            [msg.side_help_today(), todayText(room, w) ?? msg.side_help_not_listed()],
            !room[7] && room[8] ? [msg.side_help_posted(), room[8]] : null,
            [<><span aria-hidden="true" {...stylex.props(k.icon)}>{"\u267F\uFE0E"}</span>{msg.side_help_wheelchair()}</>, accessText(room)],
            [msg.side_help_changing(), changingText(room)],
            room[12] ? [msg.side_help_note(), room[12]] : null,
          ]} />
          {walkLink(room[1], room[0])}
        </div>
      ),
    };
  }
  if (place && help && point && at) {
    const src = help.srcs[place[12]];
    const phoneNode = place[6] ? (
      <a href={localHref(`tel:${place[6].replace(/[^\d]/g, "")}`)} {...stylex.props(k.a)}>
        {place[6]}
      </a>
    ) : null;
    const sourceNode = (
      <>
        <a href={localHref(src?.url)} target="_blank" rel="noopener" {...stylex.props(k.a)}>
          {src?.name}
        </a>
        {src ? `, ${day(src.as_of)}` : ""}
      </>
    );
    return {
      label: `${point.sub}: ${place[4]}`,
      name: place[4],
      body: (
        <div {...stylex.props(k.card)}>
          <p {...stylex.props(k.sub)}>{helpKind(HELP_KINDS[place[2]] ?? "food")} · {point.sub}</p>
          <p {...stylex.props(k.state, STATE[point.tone])}>{point.state}</p>
          <Facts rows={[
            ...(place[8] ?? []).filter((sc) => sc.week).map((sc) => {
              const today = dayIntervals(sc, at);
              return [
                sc.what ? msg.side_help_what_today({ what: helpWord(sc.what) }) : msg.side_help_today(),
                today.length ? today.map(([o, c]) => span(o, c)).join(", ") : msg.side_help_closed_today(),
              ] as const;
            }),
            place[9] ? [msg.side_help_posted(), place[9]] : null,
            place[5] ? [msg.side_help_address(), place[5]] : null,
            phoneNode ? [msg.side_help_phone(), phoneNode] : null,
            place[10] ? [msg.side_help_offers(), helpNote(place[10])] : null,
            [msg.side_help_source(), sourceNode],
          ]} />
          {place[7] ? <a href={localHref(place[7])} target="_blank" rel="noopener" {...stylex.props(k.a)}>{msg.side_help_website()}</a> : null}
          {walkLink(place[1], place[0])}
        </div>
      ),
    };
  }
  return null;
}

export function Help({ boot, m, keyless = false, restroomsOnly = false, listed = false }: { boot: Boot; m: RestroomMap; keyless?: boolean; listed?: boolean; restroomsOnly?: boolean }) {
  useEffect(() => {
    if (restroomsOnly && !/(?:^#|&)hk=/.test(location.hash)) setHelpKinds([RESTROOMS]);
  }, [restroomsOnly]);
  const { points, rr, failed } = useHelpPoints(boot);
  const picked = usePickedRestroom();
  const kinds = useHelpKinds();
  useEffect(() => {
    if (!rr) return;
    const h = /(?:^#|&)rr=(-?[\d.]+),(-?[\d.]+)/.exec(location.hash);
    if (h) pickRestroomAt(rowAt(rr.rows, Number(h[1]), Number(h[2])));
  }, [rr]);
  const fc = useMemo(() => (points ? helpFeatures(points, kinds) : null), [points, kinds]);
  useEffect(() => { if (fc) m.setRestrooms(fc, picked); }, [m, fc, picked]);
  useEffect(() => () => { m.setRestrooms(null); pickRestroomAt(null); }, [m]);
  const open = useMemo(() => (points ? points.filter((p) => kinds.has(p.kind) && !p.small && p.tone === 0).length : 0), [points, kinds]);
  const shown = usePickedPlace(boot);
  return (
    <>
      {keyless ? null : (
        <Docked>
          <aside aria-label={msg.side_help_title()} {...stylex.props(k.key, !!shown && k.wide)}>
            <div {...stylex.props(k.head)}>
              <span {...stylex.props(k.title)}>{msg.side_help_title()}</span>
              {points ? <span {...stylex.props(k.n)}>{msg.side_help_open_now({ n: open.toLocaleString(intlLocale()) })}</span> : null}
            </div>
            {failed ? <p {...stylex.props(k.note)}>{msg.side_help_failed()}</p> : !points ? <p {...stylex.props(k.note)}>{msg.side_loading()}</p> : (
              <>
                <div {...stylex.props(k.wide)}><KindChips points={points} /></div>
                <p {...stylex.props(k.note, k.noteKey)}>{msg.side_help_ring()}</p>
              </>
            )}
          </aside>
        </Docked>
      )}
      {shown && !listed ? (
        <MapCard label={shown.label} onClose={() => pickRestroomAt(null)} head={<span {...stylex.props(k.name)}>{shown.name}</span>}>
          {shown.body}
        </MapCard>
      ) : null}
    </>
  );
}

const k = stylex.create({
  chips: { display: "flex", flexWrap: "wrap", gap: space.s1, marginTop: space.s2 },
  chip: {
    display: "inline-flex", alignItems: "center", gap: space.s1, minHeight: layout.hit, paddingInline: space.s2,
    borderRadius: shape.round, cornerShape: "round", borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2,
    backgroundColor: { default: "transparent", ":hover": color.raise }, color: color.fg2, fontSize: t.xs, whiteSpace: "nowrap", cursor: "pointer",
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
  },
  chipOn: { boxShadow: depth.lift, backgroundColor: color.select, borderColor: color.edge2, color: color.fg },
  swatch: { display: "inline-block", width: space.s2, height: space.s2, borderRadius: "50%", cornerShape: "round", borderWidth: shape.border, borderStyle: "solid", flexShrink: 0 },
  head: { display: "flex", alignItems: "baseline", gap: space.s2, justifyContent: "space-between" },
  title: { fontWeight: t.w500, color: color.fg },
  name: { fontWeight: t.w600, color: color.fg, fontSize: t.md },
  n: { marginInlineStart: "auto", color: color.fg3, fontVariantNumeric: "tabular-nums", fontSize: t.xs },
  sub: { margin: 0, color: color.fg3, fontSize: t.xs },
  state: { margin: 0, fontWeight: t.w600 },
  open: { color: color.better }, unsure: { color: color.typical }, shut: { color: color.fg2 },
  note: { margin: 0, marginTop: space.s1, fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  a: { color: color.ice, fontSize: t.sm, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: space.s0 },
  facts: { margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", columnGap: space.s3, rowGap: space.s1, fontSize: t.sm },
  dt: { color: color.fg3 },
  icon: { marginInlineEnd: space.s1, color: color.fg2 },
  dd: { margin: 0, color: color.fg2, overflowWrap: "anywhere", whiteSpace: "pre-line" },
  card: { display: "grid", gap: space.s2, fontSize: t.sm },
  noteKey: { display: { default: "block", [media.phone]: "none" } },
  wide: { display: { default: null, [media.phone]: "none" } },
  key: { flexShrink: 0, pointerEvents: "auto", minWidth: layout.lanes0, maxWidth: "100%", backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: shape.border, borderStyle: "solid", borderColor: color.edge2, paddingBlock: space.s2, paddingInline: space.s3, fontSize: t.sm },
});
const STATE = [k.open, k.unsure, k.shut, k.shut];
