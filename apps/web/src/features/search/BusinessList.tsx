// Lazy typing suggestions for places, businesses and landlords (ADR 0024).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { businessTitle, searchBusinesses, type BusinessHit } from "../../lib/businessSearch";
import type { PlaceTyped } from "../../lib/placeTyped";
import { cached, type BusinessFiles } from "../../lib/businessName";
import { nearPlace, splitPlace } from "../../lib/businessPlace";
import type { Places } from "../../lib/data";
import { m } from "../../paraglide/messages.js";
import { intlLocale } from "../../lib/i18n";
import type { LandlordHit } from "../../lib/landlordName";
import type { SearchAs } from "./route";
import { drop, dropAt, KindIcon, ReadAsRow, useListKeys } from "./Suggest";
const INSET = `calc(${space.s2} + ${space.s0})`;
const NUDGE = `calc(${space.s1} + ${space.s0})`;

export type { BusinessFiles } from "../../lib/businessName";
export const BUSINESS_LIST_ID = "bh-business-list";

const tagLabel = (tag: string) =>
  tag === "A" || tag === "B" || tag === "C" ? m.app_biz_tag_grade({ grade: tag })
    : tag === "P" ? m.app_biz_tag_pending() : tag === "X" ? m.app_biz_tag_closed() : tag;

const KIND: Record<PlaceTyped["kind"], () => string> = {
  Neighborhood: m.app_table_nta,
  Borough: m.app_ex_borough,
  Compare: m.search_compare,
};

export function BusinessSuggest({
  q, input, files, onPick, place, places = [], onPlace, named, areas, landlords, onLandlord, as = "auto", onReading,
}: {
  q: string; input: HTMLInputElement; files: BusinessFiles; onPick: (id: string) => void;
  place?: string; places?: PlaceTyped[]; onPlace?: (go: string) => void;
  named?: (q: string) => Promise<boolean>; areas?: Places;
  landlords?: (q: string) => Promise<LandlordHit[]>; onLandlord?: (id: string) => void;
  as?: SearchAs; onReading?: (kind: SearchAs | null) => void;
}) {
  const [allHits, setHits] = useState<BusinessHit[]>([]);
  const [allLand, setLand] = useState<LandlordHit[]>([]);
  const hits = as === "auto" || as === "business" ? allHits : [];
  const land = (as === "auto" || as === "landlord") && onLandlord ? allLand.slice(0, as === "auto" ? 3 : 8) : [];
  const [active, setActive] = useState(-1);
  const [closed, setClosed] = useState(false);
  const placeRef = useRef(place);
  placeRef.current = place;
  const nPlaces = onPlace && (as === "auto" || as === "place") ? places.length : 0;
  const nLand = land.length;
  const nPlacesRef = useRef(nPlaces);
  nPlacesRef.current = nPlaces;
  const placesKey = places.map((p) => p.go).join("|");
  useEffect(() => { setActive(nPlaces ? 0 : (i) => (place && i === 0 ? -1 : i)); }, [place, placesKey, nPlaces]);

  useEffect(() => {
    let live = true;
    setClosed(false);
    setActive(nPlacesRef.current ? 0 : -1);
    if (q.trim().length < 3) { setHits([]); setLand([]); return; }
    const timer = setTimeout(() => {
      void searchBusinesses(q, files.manifest, cached(files), 6).then(async (h) => {
        if (!live) return;
        const split = !h.length && areas ? splitPlace(q, areas) : undefined;
        if (split && areas) h = await searchBusinesses(split.name, files.manifest, cached(files), 6, nearPlace(split.place, areas)).catch(() => []);
        if (!live) return;
        const building = h[0]?.whole && !placeRef.current && named ? await named(q).catch(() => false) : false;
        if (!live) return;
        setHits(h);
        setActive((i) => (nPlacesRef.current ? Math.max(0, Math.min(i, nPlacesRef.current - 1)) : h[0]?.whole && !placeRef.current && !building ? 0 : -1));
      }, () => {});
      if (landlords) void landlords(q).then((l) => { if (live) setLand(l); }, () => {});
    }, 150);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const rows = nPlaces + nLand + hits.length;
  const open = rows > 0 && !closed;
  const firstLand = nPlaces + hits.length;
  const openAt = (i: number): (() => void) | undefined => {
    if (i >= 0 && i < nPlaces && onPlace) return () => onPlace(places[i]!.go);
    if (i >= nPlaces && i < firstLand) return () => onPick(hits[i - nPlaces]!.id);
    if (i >= firstLand && i < rows && onLandlord) return () => onLandlord(land[i - firstLand]!.id);
    return undefined;
  };
  useListKeys({
    input, listId: BUSINESS_LIST_ID, open, count: rows, active, setActive, wrapUpFromNeg: true,
    onEnter: () => { const go = openAt(active); if (!go) return false; go(); return true; },
    onClose: () => setClosed(true),
  });

  const chosen: SearchAs | null = !open || active < 0 ? null : active < nPlaces ? "place" : active < firstLand ? "business" : "landlord";
  const tell = useRef(onReading);
  tell.current = onReading;
  useEffect(() => { tell.current?.(chosen); }, [chosen]);
  useEffect(() => () => tell.current?.(null), []);

  const found: SearchAs[] = [
    ...(places.length ? ["place" as const] : []),
    ...(allHits.length ? ["business" as const] : []),
    ...(allLand.length ? ["landlord" as const] : []),
    "question",
  ];
  if (!open) return null;

  const bizCap = nPlaces ? m.app_biz_with_words()
    : place && active < 0 ? m.app_biz_enter_opens({ place })
    : hits[0] && hits[0].branches > 1 && !hits[0].whole
      ? m.app_biz_branches({ name: businessTitle(hits[0].name), count: hits[0].branches, n: hits[0].branches.toLocaleString(intlLocale()) })
      : m.app_biz_businesses();

  return createPortal(
    <div role="region" aria-label={m.app_biz_region()} {...stylex.props(drop.box)} style={dropAt(input, input.closest("header") ? undefined : layout.rail)} onMouseDown={(e) => e.preventDefault()}>
      <ReadAsRow input={input} kinds={found} />
      <ul id={BUSINESS_LIST_ID} role="listbox" aria-label={nPlaces ? m.app_biz_places_and() : m.app_biz_businesses()} {...stylex.props(s.list)}>
        {nPlaces ? <li role="presentation" {...stylex.props(drop.cap, drop.capIcon)}>{m.app_biz_places()}</li> : null}
        {places.slice(0, nPlaces).map((p, i) => (
          <li key={p.go} id={`${BUSINESS_LIST_ID}-${i}`} role="option" aria-selected={i === active}
            {...stylex.props(drop.row, s.row, i === active && drop.on)} onMouseDown={() => onPlace?.(p.go)} onMouseEnter={() => setActive(i)}>
            <KindIcon kind={p.kind === "Compare" ? "compare" : "place"} />
            <span {...stylex.props(s.text)}><span {...stylex.props(s.name)}>{p.name}</span></span>
            <span {...stylex.props(s.tag)}>{KIND[p.kind]()}</span>
          </li>
        ))}
        {hits.length ? <li role="presentation" {...stylex.props(drop.cap, drop.capIcon, nPlaces > 0 && s.group)}>{bizCap}</li> : null}
        {hits.map((h, j) => {
          const i = j + nPlaces;
          const [addr, ...rest] = h.sub.split(", ");
          const where = [addr ? businessTitle(addr) : "", ...rest].filter(Boolean).join(", ");
          return (
            <li key={h.id} id={`${BUSINESS_LIST_ID}-${i}`} role="option" aria-selected={i === active}
              {...stylex.props(drop.row, s.row, i === active && drop.on)} onMouseDown={() => onPick(h.id)} onMouseEnter={() => setActive(i)}>
              <KindIcon kind="shop" />
              <span {...stylex.props(s.text)}>
                <span {...stylex.props(s.name)}>{businessTitle(h.name)}</span>
                {where ? <span {...stylex.props(s.where)}>{where}</span> : null}
              </span>
              <span {...stylex.props(s.tag, (h.tag === "C" || h.tag === "X") && s.bad)}>{tagLabel(h.tag)}</span>
            </li>
          );
        })}
        {nLand ? <li role="presentation" {...stylex.props(drop.cap, drop.capIcon, firstLand > 0 && s.group)}>{m.app_biz_landlords()}</li> : null}
        {land.map((l, j) => {
          const i = j + firstLand;
          return (
            <li key={l.id} id={`${BUSINESS_LIST_ID}-${i}`} role="option" aria-selected={i === active}
              {...stylex.props(drop.row, s.row, i === active && drop.on)} onMouseDown={() => onLandlord?.(l.id)} onMouseEnter={() => setActive(i)}>
              <KindIcon kind="landlord" />
              <span {...stylex.props(s.text)}><span {...stylex.props(s.name)}>{l.name}</span></span>
              <span {...stylex.props(s.tag)}>{m.search_landlord_buildings({ n: l.lots.toLocaleString(intlLocale()), count: l.lots })}</span>
            </li>
          );
        })}
      </ul>
      <p {...stylex.props(drop.cap, s.foot)}><span {...stylex.props(drop.keys)}>{m.app_biz_keys()}</span></p>
    </div>,
    document.body,
  );
}

const s = stylex.create({
  group: { marginTop: NUDGE },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  row: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", columnGap: INSET },
  text: { display: "flex", flexDirection: "column", rowGap: space.s0, minWidth: 0 },
  name: { fontSize: t.md, color: color.fg, overflowWrap: "break-word" },
  where: { fontSize: t.sm, color: color.fg3, overflowWrap: "break-word" },
  tag: { fontSize: t.xs, color: color.fg2, whiteSpace: "nowrap" },
  bad: { color: color.danger },
  foot: { display: { default: "flex", [media.noHover]: "none" } },
});
